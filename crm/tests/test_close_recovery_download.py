import hashlib
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('close_download',Path(__file__).parents[1]/'scripts/close-recovery-download.py')
close=importlib.util.module_from_spec(spec);spec.loader.exec_module(close)

class LocalSftp:
    lstat=staticmethod(os.lstat)
    normalize=staticmethod(os.path.realpath)
    listdir=staticmethod(os.listdir)
    open=staticmethod(open)
    remove=staticmethod(os.unlink)
    rmdir=staticmethod(os.rmdir)

class CloseDownload(unittest.TestCase):
    def fixture(self,root):
        folder=root/'download';folder.mkdir();expected={}
        for name in close.ORDER:
            data=('temporary '+name).encode();(folder/name).write_bytes(data)
            expected[name]=hashlib.sha256(data).hexdigest()
        return folder,expected

    def test_removes_only_expected_files_and_preserves_private_backup(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);archive=root/'private-backup.dump.gpg';archive.write_bytes(b'keep encrypted archive')
            folder,expected=self.fixture(root)
            self.assertTrue(close.remove_verified_files(LocalSftp(),str(folder),expected))
            self.assertFalse(folder.exists());self.assertEqual(archive.read_bytes(),b'keep encrypted archive')
            self.assertFalse(close.remove_verified_files(LocalSftp(),str(folder),expected))

    def test_changed_or_unexpected_file_stops_before_any_deletion(self):
        for kind in ['changed','extra']:
            with tempfile.TemporaryDirectory() as d:
                folder,expected=self.fixture(Path(d))
                (folder/('index.html' if kind=='changed' else 'other.txt')).write_text('changed')
                before=set(os.listdir(folder))
                with self.assertRaises(ValueError):close.remove_verified_files(LocalSftp(),str(folder),expected)
                self.assertEqual(set(os.listdir(folder)),before)

    def test_symlink_is_not_followed_or_removed(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);folder,expected=self.fixture(root)
            (root/'preserve').write_text('keep');(folder/'backup.php').unlink();(folder/'backup.php').symlink_to(root/'preserve')
            with self.assertRaises(ValueError):close.remove_verified_files(LocalSftp(),str(folder),expected)
            self.assertEqual((root/'preserve').read_text(),'keep');self.assertEqual(len(os.listdir(folder)),5)
