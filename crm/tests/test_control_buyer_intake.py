import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('buyer_control',Path(__file__).parents[1]/'scripts/control-buyer-intake.py')
control=importlib.util.module_from_spec(spec);spec.loader.exec_module(control)

class LocalSftp:
    lstat=staticmethod(os.lstat)
    normalize=staticmethod(os.path.realpath)
    chmod=staticmethod(os.chmod)
    remove=staticmethod(os.remove)
    posix_rename=staticmethod(os.replace)
    def open(self,path,mode):return open(path,mode.replace('wx','xb'))

class BuyerControl(unittest.TestCase):
    def env(self,action='open'):return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',SFTP_VERIFIED_RSA_ONLY='true',FOODS_BUYER_ACTIVATION_AUTHORISED='true',FOODS_BUYER_ACTION=action,GITHUB_SHA='b'*40,FOODS_PAUSED_BUYER_SHA='a'*40,FOODS_HOSTED_BUYER_SHA='c'*40,FOODS_HOSTED_BUYER_RUN='101',GITHUB_RUN_ID='123')
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);self.root=Path(tmp.name)
        for path in ['public_html/api','public_html/assets','private-auth/foods-buyer-live/rate','private-auth/foods-supplier-live/rate','private-auth/foods-buyer-releases/'+('a'*40)]:self.root.joinpath(path).mkdir(parents=True)
        for kind,enabled in [('buyer',False),('supplier',True)]:
            private=self.root/('private-auth/foods-'+kind+'-live');private.chmod(0o700);(private/'rate').chmod(0o700)
            target=private/'config.json';target.write_text(json.dumps(dict(schema_version=1,enabled=enabled,project_ref='fpseihhfrkhpbmpahqgm',server_key='sb_secret_'+'x'*25)));target.chmod(0o600)
        self.config=self.root/'private-auth/foods-buyer-live/config.json';self.supplier_config=self.root/'private-auth/foods-supplier-live/config.json'
        paused=control.release.bundle()
        for name,data in {**paused,**{name:b'supplier '+name.encode() for name in control.base.FILES}}.items():self.root.joinpath('public_html',name).write_bytes(data)
        self.folder=self.root/'private-auth/foods-buyer-releases'/('a'*40);self.folder.chmod(0o700)
        (self.folder/'receipt.json').write_text(json.dumps(dict(source_commit='a'*40,status='released-paused',rollback_to_original_verified=True,files={name:{'new_sha256':control.base.digest(data)} for name,data in paused.items()})))
        self.evidence=dict(source_commit='c'*40,run_id='101',project_ref='fpseihhfrkhpbmpahqgm',hosted_receipt=True,exact_retry_same_receipt=True,changed_replay_denied=True,temporary_files_removed=True,database_receipt_verified=True,one_application_after_retry=True,synthetic_application_closed=True,commercial_records_unchanged=True,owner_admin_preserved=True)
        (self.folder/'hosted-101.json').write_text(json.dumps(self.evidence))
        for obj,name,value in [(control.route,'HOME',str(self.root)),(control.release.settings.route,'HOME',str(self.root)),(control.route,'inspect',lambda _:None),(control,'verify_public',lambda *_:None)]:
            p=patch.object(obj,name,value);p.start();self.addCleanup(p.stop)
    def test_open_rehearses_pause_and_preserves_supplier(self):
        supplier=self.supplier_config.read_bytes();key=json.loads(self.config.read_text())['server_key'];states=[]
        def verify(active,page):
            self.assertEqual(json.loads(self.config.read_text())['enabled'],active);self.assertEqual((self.root/'public_html/enquire.html').read_bytes(),page);states.append(active)
        with patch.object(control,'verify_public',side_effect=verify):result=control.control(LocalSftp(),self.env())
        self.assertEqual(states,[True,False,True]);self.assertTrue(result['live_pause_and_reopen_verified']);self.assertEqual(self.supplier_config.read_bytes(),supplier)
        self.assertEqual(json.loads(self.config.read_text())['server_key'],key);self.assertEqual(self.config.stat().st_mode&0o777,0o600)
        self.assertIn(b'assets/main.js?v=',(self.root/'public_html/enquire.html').read_bytes())
    def test_missing_or_incomplete_evidence_blocks_open(self):
        for change in [{'database_receipt_verified':False},{'source_commit':'d'*40}]:
            (self.folder/'hosted-101.json').write_text(json.dumps({**self.evidence,**change}))
            with self.assertRaises(ValueError):control.control(LocalSftp(),self.env())
            self.assertFalse(json.loads(self.config.read_text())['enabled'])
    def test_failure_after_enable_pauses_before_return(self):
        def verify(active,_):
            if active:raise ValueError('synthetic HTTP failure')
        with patch.object(control,'verify_public',side_effect=verify):
            with self.assertRaises(ValueError):control.control(LocalSftp(),self.env())
        self.assertFalse(json.loads(self.config.read_text())['enabled']);self.assertEqual((self.root/'public_html/enquire.html').read_bytes(),control.release.bundle()['enquire.html'])
    def test_pause_works_with_missing_evidence_and_changed_page(self):
        control.control(LocalSftp(),self.env());(self.folder/'receipt.json').unlink();(self.root/'public_html/enquire.html').write_text('independent edit')
        with self.assertRaises(ValueError):control.control(LocalSftp(),self.env('pause'))
        self.assertFalse(json.loads(self.config.read_text())['enabled']);self.assertEqual((self.root/'public_html/enquire.html').read_text(),'independent edit')
    def test_no_authorisation_no_connection(self):
        with patch.object(control.route.connection,'main') as connect:
            with self.assertRaises(ValueError):control.run({**self.env(),'FOODS_BUYER_ACTIVATION_AUTHORISED':'false'})
            connect.assert_not_called()
