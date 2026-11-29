import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('backup', Path(__file__).parents[1] / 'scripts/encrypted-backup.py')
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class EncryptedBackup(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not shutil.which('gpg'):
            raise RuntimeError('GPG is required to verify encrypted backup and recovery.')
        cls.keys = tempfile.TemporaryDirectory()
        cls.env = {**os.environ, 'GNUPGHOME': cls.keys.name}
        subprocess.run(['gpg', '--no-options', '--batch', '--pinentry-mode', 'loopback',
                        '--passphrase', '', '--quick-generate-key',
                        'Disposable Foods backup test <backup@invalid.test>', 'rsa2048', 'encr', '1d'],
                       env=cls.env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        listed = subprocess.run(['gpg', '--no-options', '--batch', '--with-colons', '--list-keys'],
                                env=cls.env, check=True, capture_output=True, text=True).stdout
        cls.fingerprint = next(line.split(':')[9] for line in listed.splitlines() if line.startswith('fpr:'))

    @classmethod
    def tearDownClass(cls):
        subprocess.run(['gpgconf', '--kill', 'gpg-agent'], env=cls.env, check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.keys.cleanup()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.output = self.root / 'fixture.dump.gpg'

    def emit(self, source, recipient=None, timeout=10):
        return backup.encrypt_dump([sys.executable, '-c', source], self.env,
                                   recipient or self.fingerprint, self.output, timeout=timeout)

    def assert_no_backup(self):
        self.assertEqual(list(self.root.iterdir()), [])

    def test_encrypt_decrypt_byte_parity_and_private_file(self):
        receipt = self.emit("import sys; sys.stdout.buffer.write(b'PGDMP' + bytes(range(256)) * 10000)")
        decrypted = subprocess.run(['gpg', '--no-options', '--batch', '--decrypt', str(self.output)],
                                   env=self.env, check=True, capture_output=True).stdout
        self.assertEqual(decrypted, b'PGDMP' + bytes(range(256)) * 10000)
        self.assertEqual(self.output.stat().st_mode & 0o777, 0o600)
        self.assertFalse(receipt['restore_verified'])
        self.assertEqual(list(self.root.iterdir()), [self.output])

    def test_producer_failure_cannot_publish_a_validly_encrypted_partial_dump(self):
        with self.assertRaises(backup.BackupError):
            self.emit("import sys; print('partial private buyer data'); sys.exit(7)")
        self.assert_no_backup()

    def test_producer_warning_requires_review_and_does_not_leak(self):
        with self.assertRaises(backup.BackupError) as caught:
            self.emit("import sys; print('dump'); print('sensitive diagnostic', file=sys.stderr)")
        self.assertNotIn('sensitive', str(caught.exception))
        self.assert_no_backup()

    def test_missing_recovery_key_cannot_publish(self):
        with self.assertRaises(backup.BackupError):
            self.emit("print('dump')", recipient='F' * 40)
        self.assert_no_backup()

    def test_timeout_cleans_up_incomplete_export(self):
        with self.assertRaises(backup.BackupError):
            self.emit('import time; time.sleep(20)', timeout=0.1)
        self.assert_no_backup()

    def test_never_overwrites_existing_backup_or_follows_symlink(self):
        self.output.write_bytes(b'previous encrypted backup')
        with self.assertRaises(backup.BackupError):
            self.emit("print('new')")
        self.assertEqual(self.output.read_bytes(), b'previous encrypted backup')
        self.output.unlink()
        self.output.symlink_to(self.root / 'missing')
        with self.assertRaises(backup.BackupError):
            self.emit("print('new')")
        self.assertFalse((self.root / 'missing').exists())

    def test_rejects_short_key_identifier_and_shared_destination(self):
        with self.assertRaises(backup.BackupError):
            self.emit("print('dump')", recipient='DEADBEEF')
        self.root.chmod(0o755)
        with self.assertRaises(backup.BackupError):
            self.emit("print('dump')")
        self.assert_no_backup()

    def test_database_target_and_tls_cannot_be_redirected_by_libpq_environment(self):
        passfile = self.root / 'pgpass'
        passfile.touch(mode=0o600)
        command, env = backup.dump_configuration({
            'SF_CRM_BACKUP_PASSFILE': str(passfile), 'PGHOST': 'property.invalid',
            'PGHOSTADDR': '127.0.0.1', 'PGSERVICE': 'property', 'PGDATABASE': 'property',
            'PGUSER': 'another', 'PGPASSWORD': 'must-not-be-inherited', 'PGSSLMODE': 'disable',
            'PGOPTIONS': '-c search_path=other', 'DATABASE_URL': 'postgres://other'})
        self.assertEqual(env['PGHOST'], backup.HOST)
        self.assertEqual(env['PGDATABASE'], 'postgres')
        self.assertEqual(env['PGUSER'], 'postgres')
        self.assertEqual(env['PGSSLMODE'], 'verify-full')
        self.assertEqual(env['PGPASSFILE'], str(passfile))
        for key in ['PGHOSTADDR', 'PGSERVICE', 'PGPASSWORD', 'PGOPTIONS', 'DATABASE_URL']:
            self.assertNotIn(key, env)
        self.assertNotIn('must-not-be-inherited', ' '.join(command))
        passfile.chmod(0o644)
        with self.assertRaises(backup.BackupError):
            backup.dump_configuration({'SF_CRM_BACKUP_PASSFILE': str(passfile)})


if __name__ == '__main__':
    unittest.main()
