import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('buyer_release',Path(__file__).parents[1]/'scripts/release-buyer-paused.py')
release=importlib.util.module_from_spec(spec);spec.loader.exec_module(release)

class LocalSftp:
    lstat=staticmethod(os.lstat)
    normalize=staticmethod(os.path.realpath)
    chmod=staticmethod(os.chmod)
    mkdir=staticmethod(os.mkdir)
    rmdir=staticmethod(os.rmdir)
    remove=staticmethod(os.remove)
    posix_rename=staticmethod(os.replace)
    def open(self,path,mode):return open(path,mode.replace('wx','xb'))

class PausedBuyerRelease(unittest.TestCase):
    def env(self):return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',SFTP_VERIFIED_RSA_ONLY='true',FOODS_PAUSED_BUYER_RELEASE='true',GITHUB_SHA='a'*40,GITHUB_RUN_ID='123')
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup);self.root=Path(temp.name)
        for path in ['public_html/api','public_html/assets','private-auth/foods-buyer-live/rate','private-auth/foods-supplier-live/rate']:self.root.joinpath(path).mkdir(parents=True)
        for kind,enabled in [('buyer',False),('supplier',True)]:
            private=self.root/('private-auth/foods-'+kind+'-live');private.chmod(0o700);(private/'rate').chmod(0o700)
            target=private/'config.json';target.write_text(json.dumps(dict(enabled=enabled,project_ref='fpseihhfrkhpbmpahqgm',schema_version=1,server_key='sb_secret_'+'x'*25)));target.chmod(0o600)
        self.original={name:b'legacy '+name.encode() for name in release.FILES if name!='api/buyer-config.php'}
        for name,data in self.original.items():self.root.joinpath('public_html',name).write_bytes(data)
        self.supplier={name:b'supplier '+name.encode() for name in release.base.FILES}
        for name,data in self.supplier.items():self.root.joinpath('public_html',name).write_bytes(data)
        (self.root/'public_html/index.html').write_text('homepage')
        for obj,name,value in [(release.route,'HOME',str(self.root)),(release.settings.route,'HOME',str(self.root)),(release.route,'inspect',lambda _:None),(release,'config_probe',lambda *_:{'mode':'paused'})]:
            p=patch.object(obj,name,value);p.start();self.addCleanup(p.stop)
    def assert_original(self):
        for name,data in self.original.items():self.assertEqual(self.root.joinpath('public_html',name).read_bytes(),data)
        self.assertFalse((self.root/'public_html/api/buyer-config.php').exists())
    def test_rollback_rehearsal_and_supplier_isolation(self):
        seen=[]
        def verify(data):
            seen.append(True)
            for name,value in data.items():self.assertEqual(self.root.joinpath('public_html',name).read_bytes(),value)
        with patch.object(release,'verify_http',side_effect=verify):result=release.deploy(LocalSftp(),self.env())
        self.assertEqual(len(seen),2);self.assertTrue(result['rollback_to_original_verified']);self.assertFalse(result['buyer_intake_enabled'])
        for name,data in self.supplier.items():self.assertEqual(self.root.joinpath('public_html',name).read_bytes(),data)
        html=(self.root/'public_html/enquire.html').read_text();self.assertIn(release.PAUSED,html);self.assertNotIn('id="buyer-form"',html)
        self.assertEqual((self.root/'public_html/index.html').read_text(),'homepage')
        backup=self.root/'private-auth/foods-buyer-releases'/('a'*40)
        for i,name in enumerate(release.FILES):
            if name in self.original:self.assertEqual((backup/(str(i)+'.previous')).read_bytes(),self.original[name])
    def test_failed_hosted_check_restores_legacy_files(self):
        with patch.object(release,'verify_http',side_effect=ValueError('failure')):
            with self.assertRaises(ValueError):release.deploy(LocalSftp(),self.env())
        self.assert_original()
    def test_failed_final_receipt_restores_legacy_files(self):
        original=release.base.write_new
        def write(sftp,path,data,mode):
            if path.endswith('/receipt.json'):raise OSError('receipt failure')
            return original(sftp,path,data,mode)
        with patch.object(release,'verify_http'),patch.object(release.base,'write_new',side_effect=write):
            with self.assertRaises(OSError):release.deploy(LocalSftp(),self.env())
        self.assert_original()
    def test_open_buyer_or_paused_supplier_refuses_before_public_write(self):
        for kind,enabled in [('buyer',True),('supplier',False)]:
            target=self.root/('private-auth/foods-'+kind+'-live/config.json');old=target.read_bytes()
            value=json.loads(old);value['enabled']=enabled;target.write_text(json.dumps(value))
            with self.assertRaises(ValueError):release.deploy(LocalSftp(),self.env())
            self.assert_original();target.write_bytes(old)
    def test_wrong_scope_refuses_connection(self):
        with patch.object(release.route.connection,'main') as connect:
            with self.assertRaises(ValueError):release.run({**self.env(),'GITHUB_REPOSITORY':'other/repo'})
            connect.assert_not_called()
