import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('hosted', Path(__file__).parents[1] / 'scripts/hosted-backup.py')
hosted = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hosted)


class HostedBackup(unittest.TestCase):
    def test_dump_target_tls_and_read_only_are_fixed_with_full_schema_scope(self):
        command = hosted.dump_command('/private/creds', '/verified/root.crt')
        text = ' '.join(command)
        self.assertIn('PGHOST=aws-1-eu-west-2.pooler.supabase.com', command)
        self.assertIn('PGUSER=postgres.fpseihhfrkhpbmpahqgm', command)
        self.assertIn('PGSSLMODE=verify-full', command)
        self.assertIn('PGOPTIONS=-c default_transaction_read_only=on', command)
        self.assertEqual(command[command.index('--user') + 1], f'{os.getuid()}:{os.getgid()}')
        self.assertIn('--format=custom', command)
        for forbidden in ['--exclude', '--schema', '--no-owner', '--no-acl', 'PGPASSWORD']:
            self.assertNotIn(forbidden, text)

    def test_rejects_non_commissioning_branch_before_connection(self):
        with patch.object(hosted.preflight, 'check') as check:
            for branch in ['refs/heads/main', 'refs/pull/2/merge', 'refs/heads/property']:
                with self.assertRaises(hosted.backup.BackupError):
                    hosted.capture({'GITHUB_REF': branch})
            check.assert_not_called()

    def test_wrong_public_key_or_expired_key_cannot_be_used(self):
        with tempfile.TemporaryDirectory() as directory:
            key = Path(directory) / 'public.asc'
            key.write_text('-----BEGIN PGP PUBLIC KEY BLOCK-----\nfixture\n')
            for fingerprint in ['F' * 40, hosted.RECIPIENT]:
                lines = (f'pub:-:255:22:key:1:2:::::scESC:\n'
                         f'fpr:::::::::{fingerprint}:\nsub:-:255:18:key:1:2:::::e:\n'
                         'sig:!\nsig:!\n')
                with self.assertRaises(hosted.backup.BackupError):
                    hosted.import_public_recipient(key, {}, run=lambda *a, **k:
                        subprocess.CompletedProcess([], 0, lines if '--check-sigs' in a[0] else '', ''))

    def test_private_key_file_is_never_imported(self):
        with tempfile.TemporaryDirectory() as directory:
            key = Path(directory) / 'private.asc'
            key.write_text('-----BEGIN PGP PRIVATE KEY BLOCK-----\nprivate')
            with self.assertRaises(hosted.backup.BackupError):
                hosted.import_public_recipient(key, {}, run=lambda *a, **k: self.fail('must not import'))

    def test_no_database_secret_reaches_children_and_receipt_does_not_claim_restore(self):
        with tempfile.TemporaryDirectory() as destination:
            env = {'FOODS_BACKUP_DATABASE_PASSWORD': 'private:password\\', 'FOODS_BACKUP_OUTPUT_DIR': destination,
                   'GITHUB_REF': 'refs/heads/feature/phase-2-buyer-crm', 'GITHUB_RUN_ID': '123',
                   'GITHUB_SHA': 'a' * 40, 'PATH': os.environ['PATH'], 'PGHOST': 'property.invalid',
                   'SFTP_PRIVATE_KEY': 'private-key-must-not-leak'}
            def encrypt(command, clean, recipient, output):
                self.assertEqual(recipient, hosted.RECIPIENT)
                for name in ['FOODS_BACKUP_DATABASE_PASSWORD', 'SFTP_PRIVATE_KEY', 'PGHOST']:
                    self.assertNotIn(name, clean)
                mount = next(x for x in command if x.endswith('dst=/foods-auth,readonly'))
                password_file = Path(mount.split('src=')[1].split(',dst=')[0]) / 'pgpass'
                self.assertEqual(password_file.stat().st_mode & 0o777, 0o600)
                output.write_bytes(b'ciphertext fixture')
                return {'sha256': 'b' * 64, 'restore_verified': False}
            with patch.object(hosted.preflight, 'check', return_value={'project_ref': hosted.backup.PROJECT}), \
                    patch.object(hosted, 'import_public_recipient'), \
                    patch.object(hosted.backup, 'encrypt_dump', side_effect=encrypt), \
                    patch.object(hosted.subprocess, 'run'):
                receipt = hosted.capture(env)
            self.assertTrue(receipt['backup_created'])
            self.assertFalse(receipt['restore_verified'])
            self.assertNotIn('private:password', json.dumps(receipt))
            saved = next(Path(destination).glob('*.json'))
            self.assertEqual(saved.stat().st_mode & 0o777, 0o600)


if __name__ == '__main__':
    unittest.main()
