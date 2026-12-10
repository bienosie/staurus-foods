"""Private buyer config and bounded rate checks. PHP -n stubs cURL; mail is local only."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest
import uuid

ROOT=Path(__file__).resolve().parents[1]
KEY='sb_secret_SYNTHETIC_PRIVATE_BUYER_ONLY'

@unittest.skipUnless(shutil.which('php'),'PHP CLI required; runs in CI')
class BuyerRuntime(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.root=Path(self.tmp.name)
        self.api=self.root/'web/api';self.api.mkdir(parents=True)
        for name in ['enquiry.php','crm.php','buyer-config.php']:shutil.copyfile(ROOT/'site/api'/name,self.api/name)
        self.rate=self.root/'rate';self.rate.mkdir(mode=0o700)
        self.mail=self.root/'sendmail';self.mail.write_text('#!/bin/sh\ncat >> "$SF_TEST_MAIL"\n');self.mail.chmod(0o700)

    def invoke(self,changes=None,server=None,env_changes=None):
        data=dict(request_id='00000000-0000-4000-8000-000000000001',name='SYNTHETIC CONTACT',company='SYNTHETIC BUYER',email='buyer@example.invalid',destination='Test destination',commodity='Dried hibiscus flowers',quantity='1 test unit',type='Product quotation',requirements='TEST ONLY',privacy_confirmation='Accepted',submitted_at='1',website='')
        data.update(changes or {})
        request=dict(REQUEST_METHOD='POST',CONTENT_TYPE='application/x-www-form-urlencoded',HTTP_ORIGIN='https://staurusfoods.com',REMOTE_ADDR='127.0.0.1',DOCUMENT_ROOT=str(self.root/'web'));request.update(server or {})
        encode=lambda x:base64.b64encode(json.dumps(x).encode()).decode()
        code='''<?php
if(extension_loaded('curl'))throw new Exception('Curl must be disabled');
foreach(['CURLOPT_POST','CURLOPT_POSTFIELDS','CURLOPT_HTTPHEADER','CURLOPT_RETURNTRANSFER','CURLOPT_CONNECTTIMEOUT','CURLOPT_TIMEOUT','CURLOPT_FOLLOWLOCATION','CURLOPT_PROTOCOLS','CURLPROTO_HTTPS','CURLINFO_RESPONSE_CODE'] as $i=>$k)define($k,$i+1);
function curl_init($url){if($url!=='https://fpseihhfrkhpbmpahqgm.supabase.co/rest/v1/rpc/sf_submit_buyer_application')throw new Exception('Wrong target');return 1;}
function curl_setopt_array($ch,$options){$GLOBALS['options']=$options;return true;}
function curl_exec($ch){file_put_contents(getenv('SF_TEST_CAPTURE'),$GLOBALS['options'][CURLOPT_POSTFIELDS]."\\n",FILE_APPEND|LOCK_EX);return json_encode($_POST['request_id']);}
function curl_getinfo($ch,$key){return 200;}function curl_close($ch){}
'''+"$_POST=json_decode(base64_decode('"+encode(data)+"'),true);$_SERVER=json_decode(base64_decode('"+encode(request)+"'),true);register_shutdown_function(function(){fwrite(STDERR,'STATUS:'.http_response_code());});require "+repr(str(self.api/'enquiry.php'))+';'
        file=self.root/(str(uuid.uuid4())+'.php');file.write_text(code)
        env={**os.environ,'SF_CRM_ENABLED':'true','SF_CRM_URL':'https://fpseihhfrkhpbmpahqgm.supabase.co','SF_CRM_SECRET_KEY':KEY,'SF_BUYER_RATE_DIR':str(self.rate),'SF_TEST_CAPTURE':str(self.root/'capture.jsonl'),'SF_TEST_MAIL':str(self.root/'mail.txt'),**(env_changes or {})}
        result=subprocess.run(['php','-n','-d','display_errors=0','-d','sys_temp_dir='+str(self.root),'-d','sendmail_path='+str(self.mail),str(file)],env=env,capture_output=True,text=True)
        self.assertEqual(result.returncode,0,result.stderr+result.stdout);self.assertNotIn(KEY,result.stderr+result.stdout)
        return int(result.stderr.split('STATUS:')[-1]),json.loads(result.stdout)

    def private(self,enabled=False):
        parent=self.root/'private-auth';parent.mkdir(exist_ok=True)
        folder=parent/'foods-buyer-live';folder.mkdir(mode=0o700,exist_ok=True)
        (folder/'rate').mkdir(mode=0o700,exist_ok=True)
        data=dict(schema_version=1,enabled=enabled,project_ref='fpseihhfrkhpbmpahqgm',server_key=KEY)
        file=folder/'config.json';file.write_text(json.dumps(data));file.chmod(0o600)
        return file,data

    def seed(self,rows):
        file=self.rate/'buyer-rate.json';file.write_text(json.dumps(rows));file.chmod(0o600);return file

    def test_private_pause_overrides_environment_and_never_emails(self):
        self.private(False)
        self.assertEqual(self.invoke()[0],503)
        self.assertFalse((self.root/'capture.jsonl').exists());self.assertFalse((self.root/'mail.txt').exists())

    def test_private_capture_overrides_environment_without_touching_supplier_settings(self):
        file,_=self.private(True);supplier=self.root/'private-auth/foods-supplier-live';supplier.mkdir();keep=supplier/'config.json';keep.write_text('SYNTHETIC SUPPLIER SENTINEL')
        status,body=self.invoke(env_changes={'SF_CRM_ENABLED':'false','SF_CRM_URL':'https://other.supabase.co','SF_CRM_SECRET_KEY':'invalid'})
        self.assertEqual(status,200);self.assertEqual(body['reference'],'00000000-0000-4000-8000-000000000001')
        self.assertTrue((file.parent/'rate/buyer-rate.json').exists());self.assertFalse((self.rate/'buyer-rate.json').exists())
        self.assertEqual(keep.read_text(),'SYNTHETIC SUPPLIER SENTINEL')

    def test_invalid_config_permissions_and_symlinks_fail_closed(self):
        file,valid=self.private(True)
        for change in [{'enabled':'true'},{'project_ref':'other'},{'server_key':'sb_publishable_wrong'},{'unexpected':True}]:
            file.write_text(json.dumps({**valid,**change}));self.assertEqual(self.invoke()[0],503)
        file.write_text(json.dumps(valid));file.chmod(0o644);self.assertEqual(self.invoke()[0],503)
        file.chmod(0o600);(file.parent/'rate').chmod(0o755);self.assertEqual(self.invoke()[0],503)
        (file.parent/'rate').chmod(0o700);moved=file.with_name('moved.json');file.rename(moved);file.symlink_to(moved);self.assertEqual(self.invoke()[0],503)
        self.assertFalse((self.root/'capture.jsonl').exists());self.assertFalse((self.root/'mail.txt').exists())

    def test_bounded_per_ip_global_and_expired_history(self):
        for _ in range(8):self.assertEqual(self.invoke()[0],200)
        self.assertEqual(self.invoke(server={'HTTP_X_FORWARDED_FOR':'203.0.113.9'})[0],429)
        raw=(self.rate/'buyer-rate.json').read_text();self.assertLess(len(raw),32768)
        for secret in [KEY,'127.0.0.1','buyer@example.invalid','SYNTHETIC BUYER']:self.assertNotIn(secret,raw)
        self.seed([dict(ip=f'{i:064x}',at=int(time.time())) for i in range(100)])
        self.assertEqual(self.invoke(server={'REMOTE_ADDR':'203.0.113.10'})[0],429)
        self.seed([dict(ip=f'{i:064x}',at=int(time.time())-86401) for i in range(100)])
        self.assertEqual(self.invoke()[0],200);self.assertEqual(len(json.loads((self.rate/'buyer-rate.json').read_text())),1)

    def test_concurrent_requests_cannot_exceed_per_ip_ceiling(self):
        with ThreadPoolExecutor(max_workers=10) as pool:results=list(pool.map(lambda _:self.invoke()[0],range(10)))
        self.assertEqual(sorted(results),[200]*8+[429]*2)
        self.assertEqual(len((self.root/'capture.jsonl').read_text().splitlines()),8)

    def test_unsafe_rate_storage_fails_without_delivery(self):
        file=self.seed([])
        for raw in ['broken','{}','x'*32769,json.dumps([{'ip':'bad','at':int(time.time())}])]:
            with self.subTest(raw=raw[:30]):
                file.write_text(raw);self.assertEqual(self.invoke()[0],503)
        file.write_text('[]');file.chmod(0o644);self.assertEqual(self.invoke()[0],503);file.chmod(0o600)
        self.assertEqual(self.invoke(env_changes={'SF_BUYER_RATE_DIR':str(self.root/'web')})[0],503)
        other=self.root/'do-not-change';other.write_text('[]');other.chmod(0o600);file.unlink();file.symlink_to(other)
        self.assertEqual(self.invoke()[0],503);self.assertEqual(other.read_text(),'[]');file.unlink();os.link(other,file)
        self.assertEqual(self.invoke()[0],503);self.assertEqual(other.read_text(),'[]')
        self.assertFalse((self.root/'capture.jsonl').exists());self.assertFalse((self.root/'mail.txt').exists())

    def test_capture_requires_website_origin_and_legacy_email_only_still_works(self):
        self.assertEqual(self.invoke(server={'HTTP_ORIGIN':''})[0],403)
        self.assertFalse((self.root/'mail.txt').exists())
        self.assertEqual(self.invoke(env_changes={'SF_CRM_ENABLED':'false'})[0],200)
        self.assertTrue((self.root/'mail.txt').exists());self.assertFalse((self.root/'capture.jsonl').exists())
