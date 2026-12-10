from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

daily = load('daily_backup_test', Path(__file__).parents[1] / 'scripts/scheduled-backup.py')
fixture = load('daily_sftp_fixture', Path(__file__).with_name('test_backup_storage.py'))


class FakeSftp(fixture.LocalSftp):
    def listdir_iter(self, remote):
        return (path.lstat() for path in self.path(remote).iterdir())


class DailyBackupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'private-backups/foods-crm').mkdir(parents=True, mode=0o700)
        self.sftp = FakeSftp(self.root)
        self.output = self.root / 'output'
        self.output.mkdir(mode=0o700)
        self.env = {'GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm',
                    'FOODS_REPOSITORY_PUBLIC':'true','GITHUB_REPOSITORY':'bienosie/staurus-foods',
                    'SFTP_HOST':'ssh.gb.stackcp.com','SFTP_USER':'staurusfoods.com',
                    'SFTP_VERIFIED_RSA_ONLY':'true','SFTP_PRIVATE_KEY':'must-not-reach-export',
                    'FOODS_BACKUP_OUTPUT_DIR':str(self.output)}
        self.data = b'unit test encrypted fixture'
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        self.receipt = {'project_ref':'fpseihhfrkhpbmpahqgm','recipient_fingerprint':daily.hosted.RECIPIENT,
                        'backup_created':True,'restore_verified':False,'encrypted_bytes':len(self.data),
                        'sha256':hashlib.sha256(self.data).hexdigest(),'created_at_utc':stamp,
                        'filename':f'foods-{stamp}-123.dump.gpg'}

    def capture(self, env):
        self.assertFalse(any(key.startswith('SFTP_') for key in env))
        (self.output / self.receipt['filename']).write_bytes(self.data)
        return self.receipt.copy()

    def test_upload_readback_and_duplicate_day_skip(self):
        with patch.object(daily.storage.connection,'main',side_effect=lambda operation: operation(self.sftp)), \
                patch.object(daily.hosted,'capture',side_effect=self.capture) as capture:
            result = daily.run(self.env)
            self.assertTrue(result['remote_checksum_verified'])
            self.assertFalse(result['restore_verified'])
            result = daily.run(self.env)
            self.assertTrue(result['already_backed_up_today'])
            self.assertEqual(capture.call_count,1)

    def test_private_repo_or_wrong_project_stops_before_connection(self):
        for field,value in [('FOODS_REPOSITORY_PUBLIC','false'),('GITHUB_REF','refs/heads/main'),
                            ('GITHUB_REPOSITORY','other/repo'),('SFTP_HOST','elsewhere.invalid')]:
            with patch.object(daily.storage.connection,'main') as connect:
                with self.assertRaises(ValueError): daily.run({**self.env,field:value})
                connect.assert_not_called()

    def test_capacity_limit_stops_export_without_deleting_anything(self):
        with patch.object(daily.storage.connection,'main',side_effect=lambda operation: operation(self.sftp)), \
                patch.object(daily,'MAX_TOTAL',1), patch.object(daily.hosted,'capture') as capture:
            with self.assertRaises(ValueError): daily.run(self.env)
            capture.assert_not_called()

    def test_modified_prior_archive_is_not_accepted_or_overwritten(self):
        with patch.object(daily.storage.connection,'main',side_effect=lambda operation: operation(self.sftp)), \
                patch.object(daily.hosted,'capture',side_effect=self.capture) as capture:
            daily.run(self.env)
            archive = self.sftp.path(daily.DAILY + '/' + self.receipt['filename'])
            archive.write_bytes(b'x' * len(self.data))
            with self.assertRaises(ValueError): daily.run(self.env)
            self.assertEqual(capture.call_count,1)
            self.assertEqual(archive.read_bytes(),b'x' * len(self.data))

    def test_receipt_rejects_wrong_key_project_size_and_paths(self):
        for field,value in [('project_ref','other'),('recipient_fingerprint','F'*40),
                            ('filename','../outside'),('encrypted_bytes',daily.MAX_ARCHIVE+1)]:
            with self.assertRaises(ValueError): daily.validate_receipt({**self.receipt,field:value})
