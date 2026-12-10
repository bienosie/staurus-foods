#!/usr/bin/env python3
"""Operator-run Foods logical backup. Never writes an unencrypted dump to disk."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import threading

PROJECT = 'fpseihhfrkhpbmpahqgm'
HOST = f'db.{PROJECT}.supabase.co'
# Confirmed in the Foods dashboard Connect panel on 8 December 2026.
SESSION_HOST = 'aws-1-eu-west-2.pooler.supabase.com'
REPOSITORY = Path(__file__).resolve().parents[2]


class BackupError(Exception):
    pass


def connection_target(environ):
    mode = environ.get('SF_CRM_BACKUP_CONNECTION', 'direct')
    if mode == 'direct':
        return HOST, 'postgres'
    if mode == 'session':
        return SESSION_HOST, f'postgres.{PROJECT}'
    raise BackupError('Choose the pinned Foods direct or session connection.')


def private_path(path, directory=False):
    path = Path(path).expanduser().absolute()
    if path.is_symlink():
        raise BackupError('Use a real private path, not a symbolic link.')
    resolved = path.resolve(strict=True)
    info = resolved.stat()
    correct_type = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)
    if not correct_type or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise BackupError('Private paths must belong to this user and deny group/other access.')
    if resolved == REPOSITORY or REPOSITORY in resolved.parents:
        raise BackupError('Keep backup files and credentials outside the repository.')
    return resolved


def dump_configuration(environ):
    """No configurable database target or inherited libpq connection overrides."""
    if not environ.get('SF_CRM_BACKUP_PASSFILE'):
        raise BackupError('Set SF_CRM_BACKUP_PASSFILE to the private Foods database password file.')
    passfile = private_path(environ['SF_CRM_BACKUP_PASSFILE'])
    host, user = connection_target(environ)
    env = {k: v for k, v in environ.items()
           if not k.startswith('PG') and k not in ('DATABASE_URL', 'FOODS_BACKUP_DATABASE_PASSWORD')}
    env.update(PGHOST=host, PGPORT='5432', PGDATABASE='postgres', PGUSER=user,
               PGPASSFILE=str(passfile), PGSSLMODE='verify-full',
               PGSSLROOTCERT=environ.get('SF_CRM_BACKUP_ROOT_CERT', 'system'),
               PGCONNECT_TIMEOUT='15', PGAPPNAME='staurus-foods-backup')
    # One consistent snapshot, including public, sf_private and managed Auth data.
    # Global roles, hosted service configuration and Storage files are separate.
    return ['pg_dump', '--format=custom', '--no-password', '--lock-wait-timeout=30s'], env


def encrypt_dump(command, env, recipient, output, timeout=900):
    """Internal pipeline also exercised against disposable PostgreSQL by CI."""
    if not re.fullmatch(r'(?:[A-Fa-f0-9]{40}|[A-Fa-f0-9]{64})', recipient):
        raise BackupError('Use the full fingerprint of the verified recovery public key.')
    output = Path(output).expanduser().absolute()
    if not output.name.endswith('.dump.gpg'):
        raise BackupError('The output filename must end in .dump.gpg.')
    parent = private_path(output.parent, directory=True)
    output = parent / output.name
    if output.exists() or output.is_symlink():
        raise BackupError('The output already exists; choose a new filename.')
    dump = cipher = None
    reader = None
    dump_diagnostic = threading.Event()
    partial = None
    try:
        fd, partial = tempfile.mkstemp(prefix='.sf-backup-', suffix='.partial', dir=parent)
        with os.fdopen(fd, 'wb') as encrypted:
            dump = subprocess.Popen(command, env=env, stdin=subprocess.DEVNULL,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE)

            def drain_diagnostics():
                # Never print or persist database diagnostics, which may contain buyer data.
                with dump.stderr:
                    while dump.stderr.read(4096):
                        dump_diagnostic.set()

            reader = threading.Thread(target=drain_diagnostics, daemon=True)
            reader.start()
            cipher = subprocess.Popen(
                ['gpg', '--no-options', '--batch', '--no-tty', '--no-encrypt-to',
                 '--no-auto-key-retrieve', '--trust-model', 'always',
                 '--compress-algo', 'none', '--recipient', recipient.upper(), '--encrypt'],
                env=env, stdin=dump.stdout, stdout=encrypted, stderr=subprocess.DEVNULL)
            dump.stdout.close()
            cipher.wait(timeout=timeout)
            dump.wait(timeout=30)
            reader.join(timeout=5)
            if cipher.returncode != 0 or dump.returncode != 0:
                raise BackupError('Export/encryption failed. No completed backup was published.')
            if reader.is_alive() or dump_diagnostic.is_set():
                raise BackupError('The database export reported diagnostics; review privately before retrying.')
            encrypted.flush()
            os.fsync(encrypted.fileno())
        if Path(partial).stat().st_size == 0:
            raise BackupError('The encrypted output was empty.')
        digest = hashlib.sha256()
        with open(partial, 'rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(chunk)
        # Atomic, no-overwrite publication only after both processes succeed.
        os.link(partial, output)
        return {'project_ref': PROJECT, 'encrypted_bytes': output.stat().st_size,
                'sha256': digest.hexdigest(), 'recipient_fingerprint': recipient.upper(),
                'restore_verified': False}
    except (OSError, subprocess.SubprocessError) as error:
        raise BackupError('Backup failed; check private paths, PostgreSQL/GPG installation, key and connectivity.') from error
    finally:
        for process in (cipher, dump):
            if process is not None and process.poll() is None:
                process.kill()
                process.wait()
        if dump is not None and dump.stdout is not None:
            dump.stdout.close()
        if reader is not None:
            reader.join(timeout=5)
        if partial is not None:
            Path(partial).unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--recipient', required=True, help='Verified full recovery public-key fingerprint')
    parser.add_argument('--output', required=True, help='New .dump.gpg file in a private non-web directory')
    args = parser.parse_args()
    try:
        command, env = dump_configuration(os.environ)
        print(json.dumps(encrypt_dump(command, env, args.recipient, args.output)))
        return 0
    except BackupError as error:
        print(str(error), file=sys.stderr)
        return 1
    except OSError:
        # Do not surface raw exception details or database/credential paths.
        print('Backup not completed. Check the private setup and recovery guide; no success receipt issued.', file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print('Backup cancelled; no success receipt issued.', file=sys.stderr)
        return 130


if __name__ == '__main__':
    sys.exit(main())
