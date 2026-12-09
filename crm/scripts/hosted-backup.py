#!/usr/bin/env python3
"""Commission one encrypted Foods export. Never store the plaintext archive or private recovery key."""
from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

spec = importlib.util.spec_from_file_location('foods_preflight', Path(__file__).with_name('backup-preflight.py'))
preflight = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preflight)
backup = preflight.backup
RECIPIENT = '41672C047BD7DA3671AFFEEECDB141BA8F4E306E'
REPO = Path(__file__).resolve().parents[2]


def dump_command(directory, certificate):
    host, user = backup.connection_target({'SF_CRM_BACKUP_CONNECTION': 'session'})
    command = ['docker', 'run', '--rm', '--read-only', '--cap-drop=ALL',
               '--user', f'{os.getuid()}:{os.getgid()}', '--security-opt=no-new-privileges',
               '--mount', f'type=bind,src={directory},dst=/foods-auth,readonly',
               '--mount', f'type=bind,src={certificate},dst=/foods-ca/root.crt,readonly']
    settings = {'PGHOST': host, 'PGPORT': '5432', 'PGUSER': user, 'PGDATABASE': 'postgres',
                'PGPASSFILE': '/foods-auth/pgpass', 'PGSSLMODE': 'verify-full',
                'PGSSLROOTCERT': '/foods-ca/root.crt', 'PGCONNECT_TIMEOUT': '15',
                'PGAPPNAME': 'foods-encrypted-backup', 'PGOPTIONS': '-c default_transaction_read_only=on'}
    for name, value in settings.items():
        command += ['--env', f'{name}={value}']
    # No schema/table exclusions and no ownership/ACL stripping.
    return command + ['postgres:17', 'pg_dump', '--format=custom', '--no-password', '--lock-wait-timeout=30s']


def import_public_recipient(public_key, env, run=subprocess.run):
    data = Path(public_key).read_text()
    if not data.startswith('-----BEGIN PGP PUBLIC KEY BLOCK-----') or 'PRIVATE KEY' in data:
        raise backup.BackupError('Only the confirmed public recovery key is allowed.')
    base = ['gpg', '--no-options', '--batch', '--no-tty', '--no-auto-key-retrieve']
    result = run(base + ['--import', str(public_key)], env=env, capture_output=True, text=True, timeout=30)
    if result.returncode:
        raise backup.BackupError('Could not import the public recovery key.')
    result = run(base + ['--with-colons', '--check-sigs', RECIPIENT], env=env,
                 capture_output=True, text=True, timeout=30)
    lines = result.stdout.splitlines()
    pubs = [line.split(':') for line in lines if line.startswith('pub:')]
    fprs = [line.split(':')[9] for line in lines if line.startswith('fpr:')]
    encryption = [line.split(':') for line in lines if line.startswith('sub:') and 'e' in line.split(':')[11]]
    now = int(datetime.now(timezone.utc).timestamp())
    if (result.returncode or len(pubs) != 1 or not fprs or fprs[0] != RECIPIENT or
            pubs[0][1] in ('r', 'e', 'd') or not encryption or
            any(row[1] in ('r', 'e', 'd') or (row[6] and int(row[6]) <= now) for row in [pubs[0], *encryption]) or
            sum(line.startswith('sig:!') for line in lines) < 2 or any(line.startswith('sig:-') for line in lines)):
        raise backup.BackupError('The confirmed recovery key or its encryption subkey is not usable.')
    result = run(base + ['--with-colons', '--list-secret-keys'], env=env,
                 capture_output=True, text=True, timeout=30)
    if result.returncode or any(line.startswith(('sec:', 'ssb:')) for line in result.stdout.splitlines()):
        raise backup.BackupError('Backup runner must contain no private recovery keys.')


def capture(environ):
    if environ.get('GITHUB_REF') != 'refs/heads/feature/phase-2-buyer-crm':
        raise backup.BackupError('Hosted commissioning is restricted to the Foods CRM branch.')
    if not re.fullmatch(r'[0-9]+', environ.get('GITHUB_RUN_ID', '')):
        raise backup.BackupError('A commissioning workflow run ID is required.')
    certificate = REPO / 'crm/config/supabase-root.crt'
    receipt = preflight.check({**environ, 'SF_CRM_BACKUP_ROOT_CERT': str(certificate)})
    destination = backup.private_path(environ['FOODS_BACKUP_OUTPUT_DIR'], directory=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    output = destination / f'foods-{stamp}-{environ["GITHUB_RUN_ID"]}.dump.gpg'
    host, user = backup.connection_target({'SF_CRM_BACKUP_CONNECTION': 'session'})
    with tempfile.TemporaryDirectory(prefix='foods-export-') as directory:
        passfile = Path(directory) / 'pgpass'
        with open(passfile, 'x', opener=lambda p, flags: os.open(p, flags, 0o600)) as stream:
            stream.write(preflight.password_line(environ.get('FOODS_BACKUP_DATABASE_PASSWORD', ''), host, user))
        gnupg = Path(directory) / 'gnupg'
        gnupg.mkdir(mode=0o700)
        # Forward only runtime essentials; database/SFTP secrets cannot reach child environments.
        clean = {k: environ[k] for k in ('PATH', 'HOME', 'LANG', 'LC_ALL') if k in environ}
        clean['GNUPGHOME'] = str(gnupg)
        try:
            import_public_recipient(REPO / 'docs/recovery/foods-recovery-public.asc', clean)
            exported = backup.encrypt_dump(dump_command(directory, certificate), clean, RECIPIENT, output)
        finally:
            subprocess.run(['gpgconf', '--kill', 'gpg-agent'], env=clean,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    receipt.update(exported)
    receipt.update(backup_created=True, created_at_utc=stamp, filename=output.name,
                   source_commit=environ.get('GITHUB_SHA'), run_id=environ['GITHUB_RUN_ID'],
                   storage='temporary encrypted commissioning artifact', restore_verified=False,
                   scope='all schemas accessible to postgres; no exclusions',
                   omissions=['global roles/passwords', 'hosted service settings', 'Storage object files'])
    receipt_path = destination / (output.name + '.json')
    with open(receipt_path, 'x', opener=lambda p, flags: os.open(p, flags, 0o600)) as stream:
        json.dump(receipt, stream, indent=2)
        stream.write('\n')
    return receipt


if __name__ == '__main__':
    try:
        print(json.dumps(capture(os.environ)))
    except (backup.BackupError, OSError, KeyError, ValueError, subprocess.SubprocessError) as error:
        print(str(error) if isinstance(error, backup.BackupError) else
              'Hosted export did not complete. No successful backup receipt issued.', file=sys.stderr)
        sys.exit(1)
