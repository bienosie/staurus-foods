import importlib.util
from pathlib import Path
import shutil
import subprocess
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('recovery_download',Path(__file__).parents[1]/'scripts/prepare-recovery-download.py')
download=importlib.util.module_from_spec(spec);spec.loader.exec_module(download)

class RecoveryDownload(unittest.TestCase):
    def test_refuses_other_archive_paths_and_unapproved_targets(self):
        for path in ['/tmp/secret','/home/sites/10b/f/ffe8ba666a/private-backups/foods-crm/daily/../../secret']:
            with self.assertRaises(ValueError):download.download_php(path,1)
        with patch.object(download.route.connection,'main') as connect:
            with self.assertRaises(ValueError):download.run({})
            connect.assert_not_called()

    @unittest.skipUnless(shutil.which('php'),'PHP runtime required')
    def test_php_expiry_rejects_download_without_reading_archive(self):
        path='/home/sites/10b/f/ffe8ba666a/private-backups/foods-crm/daily/foods-20261210T083000Z-48505637508.dump.gpg'
        code=download.download_php(path,1).decode().removeprefix('<?php')
        result=subprocess.run(['php','-r',code],capture_output=True,text=True,check=True)
        self.assertEqual(result.stdout,'This recovery download has expired.')
        self.assertEqual(result.stderr,'')
