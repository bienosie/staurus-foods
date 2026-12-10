import base64
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('owner_browser',Path(__file__).parents[1]/'scripts/supplier-owner-browser.py')
owner=importlib.util.module_from_spec(spec);spec.loader.exec_module(owner)

class OwnerBrowserReceipt(unittest.TestCase):
    def test_unobserved_access_stops_before_connection(self):
        with patch.object(owner.receipt,'identity'),patch.object(owner.receipt.route.connection,'main') as connect:
            with self.assertRaises(ValueError):owner.run({'FOODS_OWNER_PREPARE_RUN':'123'},'--enable')
            connect.assert_not_called()

    @unittest.skipUnless(shutil.which('php'),'PHP runtime required')
    def test_actual_php_receipt_requires_matching_success_and_preserves_response(self):
        cases=[(200,True,True),(200,False,True),(500,True,True),(200,True,False),(200,None,True)]
        for status,success,matching in cases:
            with self.subTest(status=status,success=success,matching=matching),tempfile.TemporaryDirectory() as d:
                root=Path(d);public=root/'public';private=root/'private';public.mkdir();private.mkdir()
                secret='sb_secret_'+'s'*25
                (private/'config.php').write_bytes(owner.receipt.private_config(secret))
                body=owner.receipt.fixture('supplier-receipt-123-1');body.update(utm_medium='',utm_content='',utm_term='')
                response=json.dumps({'success':success,'reference':body['request_id'] if matching else 'wrong'}) if success is not None else 'not JSON'
                encoded_response=base64.b64encode(response.encode()).decode()
                (public/'handler.php').write_text("<?php http_response_code("+str(status)+");echo base64_decode('"+encoded_response+"');exit;")
                code=owner.tracked_wrapper(body,str(private),int(time.time())+100)
                self.assertNotIn(secret.encode(),code)
                (public/'relay.php').write_bytes(code)
                encoded=base64.b64encode(json.dumps(body).encode()).decode()
                invocation="$_SERVER['REQUEST_METHOD']='POST';$_SERVER['HTTP_ORIGIN']='https://staurusfoods.com';$_POST=json_decode(base64_decode('"+encoded+"'),true);require '"+str(public/'relay.php')+"';"
                result=subprocess.run(['php','-r',invocation],check=True,capture_output=True,text=True)
                self.assertEqual(result.stdout,response)
                target=private/'browser-result.json'
                expected=status==200 and success is True and matching
                self.assertEqual(target.exists(),expected)
                if expected:
                    self.assertEqual(json.loads(target.read_text()),{'request_id':body['request_id'],'status':200})
                    self.assertEqual(target.stat().st_mode & 0o777,0o600)
