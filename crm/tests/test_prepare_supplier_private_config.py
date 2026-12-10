import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('private_config',Path(__file__).parents[1]/'scripts/prepare-supplier-private-config.py')
config=importlib.util.module_from_spec(spec);spec.loader.exec_module(config)

class LocalSftp:
    lstat=staticmethod(os.lstat)
    normalize=staticmethod(os.path.realpath)
    listdir=staticmethod(os.listdir)
    chmod=staticmethod(os.chmod)
    mkdir=staticmethod(os.mkdir)
    rmdir=staticmethod(os.rmdir)
    remove=staticmethod(os.remove)
    def open(self,path,mode):return open(path,mode.replace('wx','xb'))

class PrivateConfiguration(unittest.TestCase):
    def env(self):
        return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',
            FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',
            SFTP_VERIFIED_RSA_ONLY='true',FOODS_PRIVATE_CONFIG_PREPARE='true',GITHUB_SHA='a'*40,
            FOODS_SUPPLIER_SERVER_KEY='sb_secret_'+'s'*25)
    def test_wrong_target_or_missing_authorisation_stops_before_connection(self):
        for key,value in [('FOODS_PRIVATE_CONFIG_PREPARE','false'),('SFTP_USER','other'),('GITHUB_REF','refs/heads/main')]:
            with patch.object(config.route.connection,'main') as connect:
                with self.assertRaises(ValueError):config.run({**self.env(),key:value})
                connect.assert_not_called()
    def test_private_disabled_idempotent_and_existing_change_preserved(self):
        with tempfile.TemporaryDirectory() as d,patch.object(config.route,'HOME',d),patch.object(config.route,'inspect'):
            Path(d,'private-auth').mkdir()
            result=config.prepare(LocalSftp(),self.env())
            self.assertFalse(result['intake_enabled']);self.assertFalse(result['public_files_modified'])
            self.assertNotIn(self.env()['FOODS_SUPPLIER_SERVER_KEY'],json.dumps(result))
            self.assertTrue(config.prepare(LocalSftp(),self.env())['already_prepared'])
            path=Path(d,'private-auth/foods-supplier-live/config.json')
            original=path.read_text();path.write_text(original.replace('false','true'))
            with self.assertRaises(ValueError):config.prepare(LocalSftp(),self.env())
            self.assertIn('true',path.read_text())
    def test_symlink_is_not_followed(self):
        with tempfile.TemporaryDirectory() as d,patch.object(config.route,'HOME',d),patch.object(config.route,'inspect'):
            Path(d,'private-auth').mkdir();Path(d,'other').mkdir()
            Path(d,'private-auth/foods-supplier-live').symlink_to(Path(d,'other'),target_is_directory=True)
            with self.assertRaises(ValueError):config.prepare(LocalSftp(),self.env())
            self.assertEqual(list(Path(d,'other').iterdir()),[])
    def test_failed_new_write_removes_only_own_preparation(self):
        class Broken(LocalSftp):
            def open(self,path,mode):
                if mode=='rb':raise OSError('synthetic read failure')
                return super().open(path,mode)
        with tempfile.TemporaryDirectory() as d,patch.object(config.route,'HOME',d),patch.object(config.route,'inspect'):
            Path(d,'private-auth').mkdir();keep=Path(d,'private-auth/.htpasswd.txt');keep.write_text('keep')
            with self.assertRaises(OSError):config.prepare(Broken(),self.env())
            self.assertFalse(Path(d,'private-auth/foods-supplier-live').exists())
            self.assertEqual(keep.read_text(),'keep')
