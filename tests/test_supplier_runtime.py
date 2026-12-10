"""PHP boundary tests with curl stubs under php -n: cannot call external services."""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest
from unittest.mock import patch
HANDLER=Path(__file__).resolve().parents[1]/'site/api/supplier.php'
@unittest.skipUnless(shutil.which('php'),'PHP CLI required; executed in CI')
class SupplierRuntime(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.root=Path(self.tmp.name)
        (self.root/'private').mkdir();(self.root/'web').mkdir()
    def invoke(self,changes=None,server=None,enabled='true',response=200,env_changes=None):
        data=dict(request_id='00000000-0000-4000-8000-000000000001',company='SYNTHETIC',country='Nigeria',contact_name='Test',contact_role='Owner',email='',telephone='+2348000000000',supplier_type='producer',sourcing_locations='Test state',commodity='Dried hibiscus flowers',quantity='To confirm',availability='To confirm',contact_permission='application_follow_up',website='',utm_source='test')
        data.update(changes or {})
        req=dict(REQUEST_METHOD='POST',CONTENT_TYPE='application/x-www-form-urlencoded',HTTP_ORIGIN='https://staurusfoods.com',REMOTE_ADDR='127.0.0.1',DOCUMENT_ROOT=str(self.root/'web'));req.update(server or {})
        encode=lambda x:base64.b64encode(json.dumps(x).encode()).decode()
        script='''<?php
if(extension_loaded('curl'))throw new Exception('Test requires disabled curl extension');
foreach(['CURLOPT_POST','CURLOPT_POSTFIELDS','CURLOPT_HTTPHEADER','CURLOPT_RETURNTRANSFER','CURLOPT_CONNECTTIMEOUT','CURLOPT_TIMEOUT','CURLOPT_FOLLOWLOCATION','CURLOPT_PROTOCOLS','CURLPROTO_HTTPS','CURLINFO_RESPONSE_CODE'] as $i=>$k)define($k,$i+1);
function curl_init($url){if($url!=='https://fpseihhfrkhpbmpahqgm.supabase.co/rest/v1/rpc/sf_submit_supplier_application')throw new Exception('Wrong destination');return 1;}
function curl_setopt_array($c,$v){$GLOBALS['options']=$v;return true;}
function curl_exec($c){file_put_contents(getenv('SF_TEST_CAPTURE'),$GLOBALS['options'][CURLOPT_POSTFIELDS]);return getenv('SF_TEST_RESPONSE')==='200'?json_encode($_POST['request_id']):json_encode(['code'=>getenv('SF_TEST_RESPONSE')==='400'?'22023':'PT409']);}
function curl_getinfo($c,$v){return (int)getenv('SF_TEST_RESPONSE');}function curl_close($c){}
'''+"$_POST=json_decode(base64_decode('"+encode(data)+"'),true);$_SERVER=json_decode(base64_decode('"+encode(req)+"'),true);register_shutdown_function(function(){fwrite(STDERR,'STATUS:'.http_response_code());});require "+repr(str(HANDLER))+";"
        file=self.root/'invoke.php';file.write_text(script)
        env={**os.environ,'SF_SUPPLIER_INTAKE_ENABLED':enabled,'SF_CRM_URL':'https://fpseihhfrkhpbmpahqgm.supabase.co','SF_CRM_SECRET_KEY':'sb_secret_SYNTHETIC','SF_SUPPLIER_RATE_DIR':str(self.root/'private'),'SF_TEST_CAPTURE':str(self.root/'capture.json'),'SF_TEST_RESPONSE':str(response),**(env_changes or {})}
        result=subprocess.run(['php','-n','-d','display_errors=0',str(file)],env=env,capture_output=True,text=True)
        self.assertEqual(result.returncode,0,result.stderr+result.stdout)
        return int(result.stderr.split('STATUS:')[-1]),json.loads(result.stdout)
    def test_disabled_and_method_origin_size_shape_fail_closed(self):
        self.assertEqual(self.invoke(enabled='false')[0],503)
        for server,status in [({'REQUEST_METHOD':'GET'},405),({'HTTP_ORIGIN':''},403),({'HTTP_ORIGIN':'https://evil.invalid'},403),({'CONTENT_LENGTH':'12001'},413),({'CONTENT_TYPE':'application/json'},415)]:self.assertEqual(self.invoke(server=server)[0],status)
        self.assertEqual(self.invoke({'company':['array']})[0],400)
        self.assertFalse((self.root/'capture.json').exists())
    def test_contact_permission_honeypot_and_bad_reference(self):
        for change in [{'email':'','telephone':''},{'telephone':'08000'},{'email':'bad'},{'contact_permission':''},{'website':'bot'},{'request_id':'bad'},{'commodity':'Unknown'}]:self.assertEqual(self.invoke(change)[0],400)
        self.assertFalse((self.root/'capture.json').exists())
    def test_phone_receipt_source_and_private_rate_storage(self):
        status,body=self.invoke({'telephone':'+234 800 000 0000'});self.assertEqual(status,200);self.assertTrue(body['success'])
        p=json.loads((self.root/'capture.json').read_text())['p_payload'];self.assertEqual(p['telephone'],'+2348000000000');self.assertEqual(p['email'],'');self.assertEqual(p['source'],'supplier-website');self.assertEqual(p['utm'],{'utm_source':'test'})
        for _ in range(7):self.assertEqual(self.invoke()[0],200)
        self.assertEqual(self.invoke()[0],429)
        text=(self.root/'private/supplier-rate.json').read_text();self.assertNotIn('127.0.0.1',text);self.assertNotIn('+234',text)
    def test_global_cap_corrupt_storage_and_web_directory(self):
        (self.root/'private/supplier-rate.json').write_text(json.dumps([dict(ip=str(i),at=int(time.time())) for i in range(100)]));self.assertEqual(self.invoke()[0],429)
        (self.root/'private/supplier-rate.json').write_text('corrupt');self.assertEqual(self.invoke()[0],503)
        self.assertEqual(self.invoke(env_changes={'SF_SUPPLIER_RATE_DIR':str(self.root/'web')})[0],503)
        self.assertEqual(self.invoke(env_changes={'SF_CRM_URL':'https://other.supabase.co'})[0],503)
    def test_uncertain_receipt_keeps_reference_and_does_not_claim_success(self):
        for status in [0,500,409]:
            code,body=self.invoke(response=status);self.assertEqual(code,409 if status==409 else 503);self.assertFalse(body['success']);self.assertEqual(body['reference'],'00000000-0000-4000-8000-000000000001')
        self.assertEqual(self.invoke(response=400)[0],400)
    def test_private_configuration_disabled_enabled_and_invalid_states(self):
        api=self.root/'web/api';api.mkdir()
        copied=api/'supplier.php';copied.write_bytes(HANDLER.read_bytes())
        parent=self.root/'private-auth';parent.mkdir()
        private=parent/'foods-supplier-live';private.mkdir(mode=0o700)
        rate=private/'rate';rate.mkdir(mode=0o700)
        config=private/'config.json'
        valid=dict(schema_version=1,enabled=False,project_ref='fpseihhfrkhpbmpahqgm',server_key='sb_secret_'+'s'*25)
        def write(data):config.write_text(json.dumps(data));config.chmod(0o600)
        with patch(__name__+'.HANDLER',copied):
            write(valid)
            # The private off switch overrides even a true environment flag.
            self.assertEqual(self.invoke()[0],503)
            self.assertFalse((self.root/'capture.json').exists())
            for change in [{'enabled':'true'},{'project_ref':'other'},{'server_key':'sb_publishable_wrong'},{'unexpected':True}]:
                write({**valid,**change});self.assertEqual(self.invoke()[0],503)
            write({**valid,'enabled':True});config.chmod(0o644)
            self.assertEqual(self.invoke()[0],503)
            config.chmod(0o600);rate.chmod(0o755)
            self.assertEqual(self.invoke()[0],503)
            rate.chmod(0o700)
            self.assertEqual(self.invoke(enabled='false')[0],200)
            self.assertTrue((rate/'supplier-rate.json').exists())
            moved=private/'moved.json';config.rename(moved);config.symlink_to(moved)
            self.assertEqual(self.invoke()[0],503)
