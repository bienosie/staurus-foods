import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('buyer_config',Path(__file__).parents[1]/'scripts/prepare-buyer-private-config.py')
config=importlib.util.module_from_spec(spec);spec.loader.exec_module(config)
KEY='sb_secret_'+'s'*25

class LocalSftp:
    lstat=staticmethod(os.lstat);normalize=staticmethod(os.path.realpath);listdir=staticmethod(os.listdir)
    chmod=staticmethod(os.chmod);mkdir=staticmethod(os.mkdir);rmdir=staticmethod(os.rmdir);remove=staticmethod(os.remove)
    def open(self,path,mode):return open(path,mode.replace('wx','xb'))

class BuyerPrivateConfiguration(unittest.TestCase):
    def env(self):
        return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',SFTP_VERIFIED_RSA_ONLY='true',FOODS_BUYER_PRIVATE_CONFIG_PREPARE='true',GITHUB_SHA='a'*40)
    def source(self,d):
        parent=Path(d,'private-auth');parent.mkdir()
        folder=parent/'foods-supplier-live';folder.mkdir(mode=0o700);(folder/'rate').mkdir(mode=0o700)
        file=folder/'config.json';file.write_text(json.dumps(dict(schema_version=1,enabled=True,project_ref=config.PROJECT,server_key=KEY)));file.chmod(0o600)
        (folder/'rate/supplier-rate.json').write_text('SYNTHETIC RATE SENTINEL')
        return file
    def test_wrong_target_stops_before_connection(self):
        for k,v in [('FOODS_BUYER_PRIVATE_CONFIG_PREPARE','false'),('SFTP_USER','other'),('GITHUB_REF','refs/heads/main')]:
            with patch.object(config.route.connection,'main') as connect:
                with self.assertRaises(ValueError):config.run({**self.env(),k:v})
                connect.assert_not_called()
    def test_preparation_is_disabled_and_preserves_live_supplier_bytes(self):
        with tempfile.TemporaryDirectory() as d,patch.object(config.route,'HOME',d),patch.object(config.route,'inspect'):
            source=self.source(d);before=source.read_bytes()
            result=config.prepare(LocalSftp(),self.env())
            self.assertFalse(result['intake_enabled']);self.assertTrue(result['supplier_configuration_unchanged']);self.assertTrue(result['supplier_intake_enabled']);self.assertNotIn(KEY,json.dumps(result))
            self.assertEqual(source.read_bytes(),before);self.assertEqual((source.parent/'rate/supplier-rate.json').read_text(),'SYNTHETIC RATE SENTINEL')
            target=Path(d,'private-auth/foods-buyer-live/config.json')
            self.assertFalse(json.loads(target.read_text())['enabled']);self.assertEqual(target.stat().st_mode&0o777,0o600)
            self.assertTrue(config.prepare(LocalSftp(),self.env())['already_prepared'])
            target.write_text(target.read_text().replace('false','true'))
            with self.assertRaises(ValueError):config.prepare(LocalSftp(),self.env())
            self.assertTrue(json.loads(target.read_text())['enabled']);self.assertEqual(source.read_bytes(),before)
    def test_unsafe_source_and_target_are_not_followed(self):
        with tempfile.TemporaryDirectory() as d,patch.object(config.route,'HOME',d),patch.object(config.route,'inspect'):
            source=self.source(d);source.chmod(0o644)
            with self.assertRaises(ValueError):config.prepare(LocalSftp(),self.env())
            self.assertFalse(Path(d,'private-auth/foods-buyer-live').exists());source.chmod(0o600)
            other=Path(d,'other');other.mkdir();Path(d,'private-auth/foods-buyer-live').symlink_to(other,target_is_directory=True)
            with self.assertRaises(ValueError):config.prepare(LocalSftp(),self.env())
            self.assertEqual(list(other.iterdir()),[])
    def test_failed_new_write_cleans_only_created_buyer_paths(self):
        class Broken(LocalSftp):
            def open(self,path,mode):
                if mode=='rb' and '/foods-buyer-live/' in path:raise OSError('SYNTHETIC read failure')
                return super().open(path,mode)
        with tempfile.TemporaryDirectory() as d,patch.object(config.route,'HOME',d),patch.object(config.route,'inspect'):
            source=self.source(d);before=source.read_bytes()
            with self.assertRaises(OSError):config.prepare(Broken(),self.env())
            self.assertFalse(Path(d,'private-auth/foods-buyer-live').exists());self.assertEqual(source.read_bytes(),before)
