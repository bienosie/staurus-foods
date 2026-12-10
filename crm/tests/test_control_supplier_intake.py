import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('control',Path(__file__).parents[1]/'scripts/control-supplier-intake.py')
control=importlib.util.module_from_spec(spec);spec.loader.exec_module(control)

class LocalSftp:
    lstat=staticmethod(os.lstat)
    normalize=staticmethod(os.path.realpath)
    chmod=staticmethod(os.chmod)
    remove=staticmethod(os.remove)
    posix_rename=staticmethod(os.replace)
    def open(self,path,mode):return open(path,mode.replace('wx','xb'))

class IntakeControl(unittest.TestCase):
    def env(self,action='open'):
        return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',SFTP_VERIFIED_RSA_ONLY='true',FOODS_PUBLIC_INTAKE_APPROVED='true',FOODS_INTAKE_ACTION=action,GITHUB_SHA='b'*40,FOODS_PAUSED_RELEASE_SHA='a'*40,GITHUB_RUN_ID='123' if action=='open' else '124')
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);self.root=Path(tmp.name)
        for name in ['public_html/api','public_html/assets','private-auth/foods-supplier-live/rate','private-auth/foods-supplier-releases/'+('a'*40)]:self.root.joinpath(name).mkdir(parents=True)
        private=self.root/'private-auth/foods-supplier-live';private.chmod(0o700);(private/'rate').chmod(0o700)
        self.config=private/'config.json';self.config.write_text(json.dumps(dict(schema_version=1,enabled=False,project_ref='fpseihhfrkhpbmpahqgm',server_key='sb_secret_'+'s'*25)));self.config.chmod(0o600)
        paused=control.release.bundle()
        for name,data in paused.items():self.root.joinpath('public_html',name).write_bytes(data)
        receipt_dir=self.root/'private-auth/foods-supplier-releases'/('a'*40);receipt_dir.chmod(0o700)
        (receipt_dir/'receipt.json').write_text(json.dumps(dict(source_commit='a'*40,status='released-paused',files={name:{'new_sha256':control.release.digest(data)} for name,data in paused.items()})))
        for obj,name,value in [(control.route,'HOME',str(self.root)),(control.route,'inspect',lambda _:None),(control,'verify_public',lambda active,page:None)]:
            p=patch.object(obj,name,value);p.start();self.addCleanup(p.stop)
    def test_open_then_pause_preserves_key_and_permissions(self):
        original=json.loads(self.config.read_text())
        opened=control.control(LocalSftp(),self.env());self.assertTrue(opened['intake_enabled'])
        self.assertTrue(json.loads(self.config.read_text())['enabled'])
        paused=control.control(LocalSftp(),self.env('pause'));self.assertFalse(paused['intake_enabled'])
        self.assertEqual(json.loads(self.config.read_text()),original);self.assertEqual(self.config.stat().st_mode&0o777,0o600)
        self.assertEqual((self.root/'public_html/supply.html').read_bytes(),control.release.bundle()['supply.html'])
    def test_open_requires_explicit_approval_and_exact_public_files(self):
        with patch.object(control.route.connection,'main') as connect:
            with self.assertRaises(ValueError):control.run({**self.env(),'FOODS_PUBLIC_INTAKE_APPROVED':'false'})
            connect.assert_not_called()
        (self.root/'public_html/assets/supplier-registration.js').write_text('changed')
        with self.assertRaises(ValueError):control.control(LocalSftp(),self.env())
        self.assertFalse(json.loads(self.config.read_text())['enabled'])
    def test_failed_open_verification_returns_to_paused(self):
        with patch.object(control,'verify_public',side_effect=ValueError('synthetic HTTP failure')):
            with self.assertRaises(ValueError):control.control(LocalSftp(),self.env())
        self.assertFalse(json.loads(self.config.read_text())['enabled'])
        self.assertEqual((self.root/'public_html/supply.html').read_bytes(),control.release.bundle()['supply.html'])
    def test_pause_turns_off_intake_even_when_page_has_changed(self):
        control.control(LocalSftp(),self.env())
        (self.root/'public_html/supply.html').write_text('another edit')
        with self.assertRaises(ValueError):control.control(LocalSftp(),self.env('pause'))
        self.assertFalse(json.loads(self.config.read_text())['enabled'])
        self.assertEqual((self.root/'public_html/supply.html').read_text(),'another edit')
