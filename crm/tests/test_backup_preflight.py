import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('preflight', Path(__file__).parents[1] / 'scripts/backup-preflight.py')
preflight = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preflight)


class BackupPreflight(unittest.TestCase):
    def test_secret_escaping_cleanup_read_only_and_no_leak(self):
        password = 'private:password\\with special $chars'
        captured = {}

        def run(command, **kwargs):
            mount = command[command.index('--mount') + 1]
            directory = Path(mount.split('src=')[1].split(',dst=')[0])
            captured['directory'] = directory
            self.assertEqual((directory / 'pgpass').stat().st_mode & 0o777, 0o600)
            self.assertIn('private\\:password\\\\with special $chars', (directory / 'pgpass').read_text())
            self.assertNotIn(password, repr(command) + repr(kwargs))
            self.assertNotIn('FOODS_BACKUP_DATABASE_PASSWORD', kwargs['env'])
            self.assertNotIn('PGHOST', kwargs['env'])
            self.assertEqual(command[command.index('--user') + 1], f'{os.getuid()}:{os.getgid()}')
            self.assertIn('PGSSLMODE=verify-full', command)
            self.assertIn('PGUSER=postgres.fpseihhfrkhpbmpahqgm', command)
            self.assertIn('PGOPTIONS=-c default_transaction_read_only=on', command)
            self.assertIn('begin read only;', kwargs['input'])
            self.assertIn('rollback;', kwargs['input'])
            return subprocess.CompletedProcess(command, 0, json.dumps({
                'server_version': 170012, 'read_only': True, 'tables_present': 10, 'tables_readable': 10}), '')

        receipt = preflight.check({'FOODS_BACKUP_DATABASE_PASSWORD': password,
                                   'PGHOST': 'property.invalid', 'PATH': '/usr/bin'}, run=run)
        self.assertFalse(captured['directory'].exists())
        self.assertFalse(receipt['backup_created'])
        self.assertFalse(receipt['restore_verified'])

    def test_missing_or_multiline_password_never_runs(self):
        for password in ['', 'bad\nline', 'bad\rline', 'bad\0value']:
            with self.subTest(password=repr(password)):
                with self.assertRaises(preflight.backup.BackupError):
                    preflight.check({'FOODS_BACKUP_DATABASE_PASSWORD': password},
                                    run=lambda *a, **k: self.fail('must not start'))

    def test_raw_errors_are_not_exposed(self):
        for stderr, expected in [('certificate invalid PRIVATE', 'TLS verification'),
                                 ('password authentication failed PRIVATE', 'saved password rejected by Supabase'),
                                 ('no password supplied PRIVATE', 'password-file delivery'),
                                 ('Tenant or user not found PRIVATE', 'pooler project routing'),
                                 ('timeout PRIVATE', 'network or database access')]:
            with self.assertRaises(preflight.backup.BackupError) as error:
                preflight.check({'FOODS_BACKUP_DATABASE_PASSWORD': 'secret'},
                                run=lambda *a, **k: subprocess.CompletedProcess([], 1, '', stderr))
            self.assertIn(expected, str(error.exception))
            self.assertNotIn('PRIVATE', str(error.exception))

    def test_unexpected_schema_or_version_cannot_pass(self):
        for data in [{}, {'read_only': False, 'tables_present': 10, 'tables_readable': 10, 'server_version': 170012},
                     {'read_only': True, 'tables_present': 10, 'tables_readable': 9, 'server_version': 170012},
                     {'read_only': True, 'tables_present': 10, 'tables_readable': 10, 'server_version': 180001}]:
            with self.assertRaises(preflight.backup.BackupError):
                preflight.check({'FOODS_BACKUP_DATABASE_PASSWORD': 'secret'},
                                run=lambda *a, **k: subprocess.CompletedProcess([], 0, json.dumps(data), ''))

    def test_backup_targets_are_fixed_and_secrets_are_not_inherited(self):
        with tempfile.TemporaryDirectory() as directory:
            passfile = Path(directory) / 'pgpass'
            passfile.touch(mode=0o600)
            for mode, host, user in [('direct', preflight.backup.HOST, 'postgres'),
                                     ('session', preflight.backup.SESSION_HOST,
                                      'postgres.fpseihhfrkhpbmpahqgm')]:
                _, env = preflight.backup.dump_configuration({
                    'SF_CRM_BACKUP_CONNECTION': mode, 'SF_CRM_BACKUP_PASSFILE': str(passfile),
                    'PGHOSTADDR': '127.0.0.1', 'PGUSER': 'property', 'PGSSLMODE': 'disable',
                    'DATABASE_URL': 'postgres://other', 'FOODS_BACKUP_DATABASE_PASSWORD': 'secret'})
                self.assertEqual((env['PGHOST'], env['PGUSER'], env['PGPORT']), (host, user, '5432'))
                self.assertEqual(env['PGSSLMODE'], 'verify-full')
                for key in ['PGHOSTADDR', 'DATABASE_URL', 'FOODS_BACKUP_DATABASE_PASSWORD']:
                    self.assertNotIn(key, env)
            with self.assertRaises(preflight.backup.BackupError):
                preflight.backup.connection_target({'SF_CRM_BACKUP_CONNECTION': 'transaction'})

    def test_missing_certificate_and_private_key_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            cert = Path(directory) / 'root.crt'
            for content in [None, '-----BEGIN PRIVATE KEY-----\nprivate\n-----END PRIVATE KEY-----', 'bad certificate']:
                if content is not None:
                    cert.write_text(content)
                with self.assertRaises(preflight.backup.BackupError):
                    preflight.check({'FOODS_BACKUP_DATABASE_PASSWORD': 'secret',
                                     'SF_CRM_BACKUP_ROOT_CERT': str(cert)},
                                    run=lambda *a, **k: self.fail('must not connect'))

    def test_project_certificate_is_mounted_read_only_with_hostname_verification(self):
        with tempfile.TemporaryDirectory() as directory:
            cert = Path(directory) / 'root.crt'
            # Framing fixture only; libpq validates the actual X.509 chain on connection.
            cert.write_text('-----BEGIN CERTIFICATE-----\nYWJj\n-----END CERTIFICATE-----\n')
            def run(command, **kwargs):
                self.assertIn(f'type=bind,src={cert},dst=/foods-ca/root.crt,readonly', command)
                self.assertIn('PGSSLROOTCERT=/foods-ca/root.crt', command)
                self.assertIn('PGSSLMODE=verify-full', command)
                return subprocess.CompletedProcess(command, 0, json.dumps({
                    'server_version': 170012, 'read_only': True,
                    'tables_present': 10, 'tables_readable': 10}), '')
            self.assertFalse(preflight.check({'FOODS_BACKUP_DATABASE_PASSWORD': 'secret',
                                             'SF_CRM_BACKUP_ROOT_CERT': str(cert)}, run=run)['backup_created'])


if __name__ == '__main__':
    unittest.main()
