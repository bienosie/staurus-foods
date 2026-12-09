import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('backup_storage', Path(__file__).parents[1] / 'scripts/store-first-backup.py')
storage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(storage)


class LocalSftp:
    def __init__(self, root):
        self.root = Path(root)
    def path(self, remote):
        return self.root / remote.removeprefix('/home/staurusfoods.com/').lstrip('/')
    def normalize(self, remote):
        return '/home/staurusfoods.com' if remote == '.' else remote
    def lstat(self, remote):
        return self.path(remote).lstat()
    def mkdir(self, remote, mode):
        self.path(remote).mkdir(mode=mode)
    def open(self, remote, mode):
        return self.path(remote).open('xb' if mode == 'wx' else mode)
    def chmod(self, remote, mode):
        self.path(remote).chmod(mode)
    def rename(self, source, target):
        if self.path(target).exists():
            raise FileExistsError(target)
        self.path(source).rename(self.path(target))
    def remove(self, remote):
        self.path(remote).unlink()


class BackupStorageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'private-backups').mkdir()
        self.sftp = LocalSftp(self.root)

    def test_private_verified_upload_and_idempotent_retry(self):
        result = storage.store(self.sftp, b'ciphertext fixture', b'receipt fixture')
        self.assertTrue(result['hosting_copy_verified'])
        self.assertFalse(result['restore_verified'])
        self.assertEqual(result['archive'], 'uploaded-verified')
        result = storage.store(self.sftp, b'ciphertext fixture', b'receipt fixture')
        self.assertEqual(result['archive'], 'existing-verified')
        self.assertEqual(len(list((self.root / 'private-backups/foods-crm').iterdir())), 2)

    def test_existing_different_archive_never_overwritten(self):
        storage.store(self.sftp, b'original ciphertext', b'receipt')
        with self.assertRaises(ValueError):
            storage.store(self.sftp, b'changed ciphertext!', b'receipt')
        path = self.root / 'private-backups/foods-crm' / storage.NAME
        self.assertEqual(path.read_bytes(), b'original ciphertext')

    def test_symlink_and_shared_directory_rejected(self):
        path = self.root / 'private-backups/foods-crm'
        path.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError):
            storage.store(self.sftp, b'ciphertext', b'receipt')
        path.unlink()
        path.mkdir(mode=0o755)
        with self.assertRaises(ValueError):
            storage.store(self.sftp, b'ciphertext', b'receipt')

    def test_failed_readback_removes_partial(self):
        with patch.object(storage, 'verify_file', side_effect=ValueError('corrupt remote data')):
            with self.assertRaises(ValueError):
                storage.store(self.sftp, b'ciphertext', b'receipt')
        self.assertEqual(list((self.root / 'private-backups/foods-crm').iterdir()), [])

    def test_local_hash_and_project_binding(self):
        data = b'ciphertext fixture'
        digest = hashlib.sha256(data).hexdigest()
        (self.root / storage.NAME).write_bytes(data)
        receipt = {'filename': storage.NAME, 'sha256': digest, 'encrypted_bytes': len(data),
                   'project_ref': 'fpseihhfrkhpbmpahqgm', 'recipient_fingerprint': storage.RECIPIENT,
                   'run_id': '48199896468', 'backup_created': True, 'restore_verified': False}
        path = self.root / (storage.NAME + '.json')
        path.write_text(json.dumps(receipt))
        with patch.object(storage, 'SHA', digest), patch.object(storage, 'SIZE', len(data)):
            self.assertEqual(storage.validate_local(self.root)[0], data)
            receipt['project_ref'] = 'another-project'
            path.write_text(json.dumps(receipt))
            with self.assertRaises(ValueError):
                storage.validate_local(self.root)
        with self.assertRaises(ValueError):
            storage.validate_local(self.root)


if __name__ == '__main__':
    unittest.main()
