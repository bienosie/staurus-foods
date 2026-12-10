import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest
from unittest.mock import patch
import base64

spec=importlib.util.spec_from_file_location('receipt',Path(__file__).parents[1]/'scripts/supplier-hosted-receipt.py')
receipt=importlib.util.module_from_spec(spec);spec.loader.exec_module(receipt)

class HostedReceipt(unittest.TestCase):
    def env(self):
        return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',
            FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',
            SFTP_VERIFIED_RSA_ONLY='true',FOODS_HOSTED_RELAY_APPROVED='true',GITHUB_RUN_ID='123',GITHUB_RUN_ATTEMPT='1',GITHUB_SHA='a'*40)
    def test_unapproved_or_other_targets_fail_before_connections(self):
        for key,value in [('FOODS_HOSTED_RELAY_APPROVED','false'),('GITHUB_REF','refs/heads/main'),('SFTP_USER','properties'),('GITHUB_RUN_ID','../123')]:
            with patch.object(receipt.route.connection,'main') as connect:
                with self.assertRaises(ValueError):receipt.run({**self.env(),key:value})
                connect.assert_not_called()
    def test_only_modern_secret_allowed_without_script_injection(self):
        for key in ['sb_publishable_public','legacy','sb_secret_'+"x'*25",'sb_secret_'+'x'*25+'\n']:
            with self.assertRaises(ValueError):receipt.private_config(key)
        self.assertIn(b'sb_secret_',receipt.private_config('sb_secret_'+'x'*25))
    def test_browser_preflight_has_no_server_or_database_credentials(self):
        env={**self.env(),'PATH':'/test','FOODS_SUPPLIER_SERVER_KEY':'must-not-forward','FOODS_BACKUP_DATABASE_PASSWORD':'must-not-forward','SFTP_PASSWORD':'must-not-forward'}
        with patch.object(receipt.subprocess,'run',return_value=subprocess.CompletedProcess([],0,'{"browser_access_guard":true}','')) as run:
            result=receipt.browser_run(env,'https://staurusfoods.com/supplier-receipt-123-1/','test-user','test-password',receipt.fixture('supplier-receipt-123-1'),True)
            self.assertTrue(result['browser_access_guard'])
            self.assertEqual(run.call_args.kwargs['env'],{'PATH':'/test'})
            self.assertIn('--access-check',run.call_args.args[0])
            self.assertNotIn('must-not-forward',run.call_args.kwargs['input'])
    def test_cleanup_does_not_follow_links(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'other').mkdir();(root/'other/config.php').write_text('keep')
            (root/'private').symlink_to(root/'other',target_is_directory=True)
            class Sftp:
                lstat=staticmethod(os.lstat)
                remove=staticmethod(os.unlink)
                rmdir=staticmethod(os.rmdir)
            with self.assertRaises(ValueError):receipt.cleanup(Sftp(),str(root/'public'),str(root/'private'))
            self.assertEqual((root/'other/config.php').read_text(),'keep')
    def test_cleanup_attempts_public_removal_after_private_failure(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'public').mkdir();(root/'private').mkdir()
            (root/'public/relay.php').write_text('temporary');(root/'private/config.php').write_text('private');(root/'test.htpasswd').write_text('hash')
            class Sftp:
                lstat=staticmethod(os.lstat)
                rmdir=staticmethod(os.rmdir)
                def remove(self,path):
                    if path.endswith('/config.php'):raise PermissionError('test')
                    os.unlink(path)
            with self.assertRaises(ValueError):receipt.cleanup(Sftp(),str(root/'public'),str(root/'private'),str(root/'test.htpasswd'))
            self.assertFalse((root/'test.htpasswd').exists())
            self.assertFalse((root/'public').exists());self.assertTrue((root/'private/config.php').exists())
    @unittest.skipUnless(shutil.which('php'),'PHP runtime required')
    def test_actual_php_wrapper_rejects_expired_unknown_and_array_inputs(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);public=root/'public';private=root/'private';public.mkdir();private.mkdir()
            secret='sb_secret_'+'s'*25
            (private/'config.php').write_bytes(receipt.private_config(secret))
            (public/'handler.php').write_text("<?php if(getenv('SF_CRM_SECRET_KEY')==='"+secret+"') echo 'HANDLER';")
            body=receipt.fixture('supplier-receipt-123-1')
            def run(payload,expiry):
                code=receipt.wrapper(body,str(private),expiry);self.assertNotIn(secret.encode(),code)
                (public/'relay.php').write_bytes(code)
                encoded=base64.b64encode(json.dumps(payload).encode()).decode()
                invocation="$_SERVER['REQUEST_METHOD']='POST';$_POST=json_decode(base64_decode('"+encoded+"'),true);require '"+str(public/'relay.php')+"';"
                return subprocess.run(['php','-r',invocation],check=True,capture_output=True,text=True).stdout
            future=int(time.time())+100
            self.assertEqual(run(body,future),'HANDLER')
            self.assertEqual(run({**body,'quantity':'TEST ONLY - changed replay'},future),'HANDLER')
            for payload in [{**body,'company':'real supplier'},{**body,'request_id':'other'},{**body,'email':['x']},{**body,'extra':'x'}]:
                self.assertEqual(run(payload,future),'')
            self.assertEqual(run(body,int(time.time())-1),'')

    @unittest.skipUnless(shutil.which('php'),'PHP runtime required')
    def test_browser_wrapper_binds_only_one_native_uuid_after_validation(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);public=root/'public';private=root/'private';public.mkdir();private.mkdir()
            (private/'config.php').write_bytes(receipt.private_config('sb_secret_'+'s'*25))
            (public/'handler.php').write_text("<?php echo 'HANDLER';")
            body=receipt.fixture('supplier-receipt-123-1')
            body.update(utm_medium='',utm_content='',utm_term='')
            def run(payload,origin='https://staurusfoods.com',expiry=None):
                (public/'relay.php').write_bytes(receipt.wrapper(body,str(private),expiry or int(time.time())+100,True))
                encoded=base64.b64encode(json.dumps(payload).encode()).decode()
                invocation="$_SERVER['REQUEST_METHOD']='POST';$_SERVER['HTTP_ORIGIN']='"+origin+"';$_POST=json_decode(base64_decode('"+encoded+"'),true);require '"+str(public/'relay.php')+"';"
                return subprocess.run(['php','-r',invocation],check=True,capture_output=True,text=True).stdout
            for payload in [{**body,'company':'unexpected'},{**body,'request_id':'invalid'},{**body,'request_id':['x']},{**body,'extra':'x'}]:
                self.assertEqual(run(payload),'')
            self.assertEqual(run(body,'https://preview.staurusfoods.com'),'')
            self.assertEqual(run(body,expiry=int(time.time())-1),'')
            self.assertFalse((private/'request-id.txt').exists())
            self.assertEqual(run(body),'HANDLER')
            self.assertEqual((private/'request-id.txt').read_text(),body['request_id'])
            self.assertEqual(run(body),'HANDLER')
            self.assertEqual(run({**body,'request_id':str(receipt.uuid.uuid4())}),'')
            self.assertEqual(run({**body,'quantity':'TEST ONLY - changed replay'}),'HANDLER')
            class Sftp:
                lstat=staticmethod(os.lstat)
                remove=staticmethod(os.unlink)
                rmdir=staticmethod(os.rmdir)
            for name in ['supply.html','supplier-registration.js','supplier-registration.css','supplier-privacy.html']:
                (public/name).write_text('test')
            receipt.cleanup(Sftp(),str(public),str(private))
            self.assertFalse(public.exists());self.assertFalse(private.exists())
