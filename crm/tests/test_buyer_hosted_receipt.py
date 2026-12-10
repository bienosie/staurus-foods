import base64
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

spec=importlib.util.spec_from_file_location('buyer_receipt',Path(__file__).parents[1]/'scripts/buyer-hosted-receipt.py')
receipt=importlib.util.module_from_spec(spec);spec.loader.exec_module(receipt)

class LocalSftp:
    lstat=staticmethod(os.lstat)
    normalize=staticmethod(os.path.realpath)
    remove=staticmethod(os.remove)
    rmdir=staticmethod(os.rmdir)
    def open(self,path,mode):return open(path,mode)

class BuyerReceipt(unittest.TestCase):
    def env(self):return dict(GITHUB_REPOSITORY='bienosie/staurus-foods',GITHUB_REF='refs/heads/feature/phase-2-buyer-crm',FOODS_REPOSITORY_PUBLIC='true',SFTP_HOST='ssh.gb.stackcp.com',SFTP_USER='staurusfoods.com',SFTP_VERIFIED_RSA_ONLY='true',FOODS_BUYER_HOSTED_TEST='true',GITHUB_RUN_ID='123',GITHUB_RUN_ATTEMPT='1',GITHUB_SHA='a'*40)
    def test_scope_before_connection(self):
        for key,value in [('FOODS_BUYER_HOSTED_TEST','false'),('GITHUB_REF','refs/heads/main'),('SFTP_USER','other'),('GITHUB_RUN_ATTEMPT','../')]:
            with patch.object(receipt.route.connection,'main') as connect:
                with self.assertRaises(ValueError):receipt.run({**self.env(),key:value})
                connect.assert_not_called()
    def test_cleanup_removes_only_owned_regular_files_and_rejects_links(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);public=root/'public';private=root/'private';public.mkdir();private.mkdir();(public/'api').mkdir()
            (public/'api/enquiry.php').write_text('wrapper');(private/'buyer-rate.json').write_text('[]')
            (root/'keep').write_text('untouched');auth=root/'test.htpasswd';auth.write_text('temporary hash')
            receipt.cleanup(LocalSftp(),str(public),str(private),str(auth));self.assertFalse(public.exists());self.assertFalse(private.exists());self.assertFalse(auth.exists());self.assertEqual((root/'keep').read_text(),'untouched')
            public.mkdir();(public/'api').symlink_to(root,target_is_directory=True);private.mkdir()
            with self.assertRaises(ValueError):receipt.cleanup(LocalSftp(),str(public),str(private))
            self.assertEqual((root/'keep').read_text(),'untouched')
    @unittest.skipUnless(shutil.which('php'),'PHP runtime required')
    def test_wrapper_only_accepts_fixed_fixture_before_expiry(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);public=root/'public';private=root/'private';public.mkdir();private.mkdir()
            secret='sb_secret_'+'s'*25
            (private/'config.php').write_bytes(receipt.base.guard.receipt.private_config(secret))
            (public/'handler.php').write_text("<?php if(getenv('SF_CRM_SECRET_KEY')==='"+secret+"' && getenv('SF_CRM_ENABLED')==='true') echo 'HANDLER';")
            body=receipt.fixture('buyer-receipt-123-1')
            def run(payload,expiry):
                code=receipt.wrapper(body,str(private),expiry);self.assertNotIn(secret.encode(),code);(public/'enquiry.php').write_bytes(code)
                encoded=base64.b64encode(json.dumps(payload).encode()).decode()
                invocation="$_SERVER['REQUEST_METHOD']='POST';$_POST=json_decode(base64_decode('"+encoded+"'),true);require '"+str(public/'enquiry.php')+"';"
                return subprocess.run(['php','-r',invocation],check=True,capture_output=True,text=True).stdout
            future=int(time.time())+100
            self.assertEqual(run(body,future),'HANDLER');self.assertEqual(run({**body,'quantity':'TEST ONLY - changed replay'},future),'HANDLER')
            for payload in [{**body,'company':'real buyer'},{**body,'request_id':'other'},{**body,'email':['x']},{**body,'extra':'x'}]:self.assertEqual(run(payload,future),'')
            self.assertEqual(run(body,int(time.time())-1),'')
