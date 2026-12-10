"""CI-only encrypted dump using the same streaming implementation as the operator CLI."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile

spec = importlib.util.spec_from_file_location('backup', Path(__file__).parents[2] / 'scripts/encrypted-backup.py')
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)

if os.environ.get('SF_CRM_TEST_MODE') != 'ephemeral-ci' or os.environ.get('PGDATABASE') != 'sf_crm_test':
    raise SystemExit('Only the disposable CI database is allowed.')
container = os.environ['POSTGRES_CONTAINER']
if not container or not all(c in '0123456789abcdef' for c in container):
    raise SystemExit('Expected a disposable PostgreSQL container ID.')

with tempfile.TemporaryDirectory(prefix='sf-encrypted-rehearsal-') as workspace:
    root = Path(workspace)
    keyring = root / 'keys'
    keyring.mkdir(mode=0o700)
    env = {**os.environ, 'GNUPGHOME': str(keyring)}
    try:
        subprocess.run(['gpg', '--no-options', '--batch', '--pinentry-mode', 'loopback',
                        '--passphrase', '', '--quick-generate-key',
                        'Disposable recovery fixture <backup@invalid.test>', 'rsa2048', 'encr', '1d'],
                       env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        listed = subprocess.run(['gpg', '--no-options', '--batch', '--with-colons', '--list-keys'],
                                env=env, check=True, capture_output=True, text=True).stdout
        fingerprint = next(line.split(':')[9] for line in listed.splitlines() if line.startswith('fpr:'))
        output = root / 'fixture.dump.gpg'
        backup.encrypt_dump(['docker', 'exec', container, 'pg_dump', '--username=postgres',
                             '--format=custom', '--dbname=sf_crm_test'], env, fingerprint, output)
        subprocess.run(['docker', 'exec', container, 'createdb', '--username=postgres',
                        '--template=template0', 'sf_crm_restore'], check=True)
        with subprocess.Popen(['gpg', '--no-options', '--batch', '--decrypt', str(output)],
                              env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as decrypt:
            restored = subprocess.run(['docker', 'exec', '-i', container, 'pg_restore',
                                       '--username=postgres', '--exit-on-error', '--single-transaction',
                                       '--dbname=sf_crm_restore'], stdin=decrypt.stdout)
            decrypt.stdout.close()
            decrypt.wait(timeout=60)
            if restored.returncode or decrypt.returncode:
                raise SystemExit('Disposable encrypted restore failed.')
        print(json.dumps({'encrypted_round_trip': 'passed', 'scope': 'disposable-fixtures-only'}))
    finally:
        subprocess.run(['gpgconf', '--kill', 'gpg-agent'], env=env, check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
