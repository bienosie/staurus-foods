import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('release',Path(__file__).parents[1]/'scripts/release-supplier-paused.py')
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

class PausedSupplierRelease(unittest.TestCase):
    def env(self):return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',SFTP_VERIFIED_RSA_ONLY='true',FOODS_PAUSED_SUPPLIER_RELEASE='true',GITHUB_SHA='a'*40,GITHUB_RUN_ID='123')
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup);self.root=Path(temp.name)
        for path in ['public_html/api','public_html/assets','private-auth/foods-supplier-live/rate']:self.root.joinpath(path).mkdir(parents=True)
        private=self.root/'private-auth/foods-supplier-live';private.chmod(0o700);(private/'rate').chmod(0o700)
        config=private/'config.json';config.write_text(json.dumps(dict(enabled=False,project_ref='fpseihhfrkhpbmpahqgm',schema_version=1)));config.chmod(0o600)
        self.original={name:(b'old '+name.encode()) for name in release.FILES[:-1]}
        for name,data in self.original.items():self.root.joinpath('public_html',name).write_bytes(data)
        (self.root/'public_html/index.html').write_text('unchanged homepage')
        for target,value in [('HOME',str(self.root))]:
            p=patch.object(release.route,target,value);p.start();self.addCleanup(p.stop)
        p=patch.object(release.route,'inspect');p.start();self.addCleanup(p.stop)
        p=patch.object(release,'hosted_config_probe',return_value={'intake_paused':True});p.start();self.addCleanup(p.stop)
    def test_release_restores_original_then_installs_paused_files(self):
        observed=[]
        def verify(data):
            observed.append(True)
            for name,expected in data.items():self.assertEqual(self.root.joinpath('public_html',name).read_bytes(),expected)
        with patch.object(release,'verify_http',side_effect=verify):result=release.deploy(LocalSftp(),self.env())
        self.assertEqual(len(observed),2);self.assertTrue(result['rollback_to_original_verified']);self.assertFalse(result['public_intake_enabled'])
        self.assertEqual((self.root/'public_html/index.html').read_text(),'unchanged homepage')
        html=(self.root/'public_html/supply.html').read_text();self.assertIn(release.PAUSED,html);self.assertIn(' hidden method="post"',html)
        self.assertNotIn('type="module"',html)
        backup=self.root/'private-auth/foods-supplier-releases'/('a'*40)
        for i,name in enumerate(release.FILES[:-1]):self.assertEqual((backup/(str(i)+'.previous')).read_bytes(),self.original[name])
    def test_http_failure_rolls_back_existing_and_new_files(self):
        with patch.object(release,'verify_http',side_effect=ValueError('synthetic HTTP failure')):
            with self.assertRaises(ValueError):release.deploy(LocalSftp(),self.env())
        for name,data in self.original.items():self.assertEqual(self.root.joinpath('public_html',name).read_bytes(),data)
        self.assertFalse((self.root/'public_html/supply.html').exists())
    def test_concurrent_change_is_not_overwritten(self):
        path=self.root/'public_html/supply.html';path.write_bytes(b'other deployment')
        with self.assertRaises(ValueError):release.replace(LocalSftp(),str(path),b'new',None,'123')
        self.assertEqual(path.read_bytes(),b'other deployment')
    def test_enabled_config_or_linked_target_refuses_release(self):
        target=self.root/'public_html/api/supplier.php';target.unlink();target.symlink_to(self.root/'public_html/index.html')
        with self.assertRaises(ValueError):release.deploy(LocalSftp(),self.env())
        target.unlink();target.write_text('old')
        config=self.root/'private-auth/foods-supplier-live/config.json';config.write_text(config.read_text().replace('false','true'))
        with self.assertRaises(ValueError):release.deploy(LocalSftp(),self.env())
    def test_wrong_scope_stops_before_connection(self):
        with patch.object(release.route.connection,'main') as connect:
            with self.assertRaises(ValueError):release.run({**self.env(),'FOODS_PAUSED_SUPPLIER_RELEASE':'false'})
            connect.assert_not_called()
