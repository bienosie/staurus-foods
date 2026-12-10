"""Transient protected PHP readiness check. No application writes, secrets or mail."""
import base64
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import urllib.request
import urllib.error

spec=importlib.util.spec_from_file_location('foods_route',Path(__file__).with_name('foods-preview-route.py'))
route=importlib.util.module_from_spec(spec);spec.loader.exec_module(route)

PROBE=b'''<?php
declare(strict_types=1);
header('Content-Type: application/json'); header('Cache-Control: no-store');
$curl=function_exists('curl_init'); $status=0; $code=null; $tls=false;
if($curl){
 $ch=curl_init('https://fpseihhfrkhpbmpahqgm.supabase.co/rest/v1/sf_supplier_applications?select=id&limit=0');
 curl_setopt_array($ch,[CURLOPT_HTTPHEADER=>['apikey: sb_publishable_88jdiBAo13pn4rigd6QyOw_LdYze293'],CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>3,CURLOPT_TIMEOUT=>10,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2]);
 $body=curl_exec($ch); $status=curl_getinfo($ch,CURLINFO_RESPONSE_CODE); $tls=curl_errno($ch)===0;
 $result=is_string($body)?json_decode($body,true):null; $code=is_array($result)?($result['code']??null):null; curl_close($ch);
}
$dir=(string)getenv('SF_SUPPLIER_RATE_DIR');$real=$dir!==''?realpath($dir):false;$web=realpath($_SERVER['DOCUMENT_ROOT']);
echo json_encode(['php_version'=>PHP_VERSION,'curl_available'=>$curl,'verified_tls_request_completed'=>$tls,'anonymous_supplier_access_denied'=>$status===401&&$code==='42501','supplier_rows_requested'=>0,'preview_intake_enabled'=>getenv('SF_SUPPLIER_INTAKE_ENABLED')==='true','preview_foods_url_configured'=>getenv('SF_CRM_URL')==='https://fpseihhfrkhpbmpahqgm.supabase.co','preview_server_key_present'=>getenv('SF_CRM_SECRET_KEY')!==false&&getenv('SF_CRM_SECRET_KEY')!=='','preview_private_rate_directory_ready'=>$real!==false&&$web!==false&&is_dir($real)&&is_writable($real)&&!is_link($dir)&&$real!==$web&&!str_starts_with($real,$web.DIRECTORY_SEPARATOR)]);
'''
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def run():
    env=os.environ
    if (env.get('GITHUB_REPOSITORY')!='bienosie/staurus-foods' or env.get('GITHUB_REF')!='refs/heads/feature/phase-2-buyer-crm'
        or env.get('SFTP_HOST')!='ssh.gb.stackcp.com' or env.get('SFTP_USER')!='staurusfoods.com' or env.get('SFTP_VERIFIED_RSA_ONLY')!='true'):
        raise ValueError('Foods-only guard failed')
    run_id=env.get('GITHUB_RUN_ID','');attempt=env.get('GITHUB_RUN_ATTEMPT','')
    if not re.fullmatch(r'\d+',run_id) or not re.fullmatch(r'\d+',attempt):raise ValueError('Run identity required')
    user=env.get('PREVIEW_HTTP_USER','staurus-preview');password=env.get('PREVIEW_HTTP_PASSWORD','')
    if not password or ':' in user:raise ValueError('Preview credentials required')
    token=base64.b64encode((user+':'+password).encode()).decode()
    name='supplier-readiness-'+run_id+'-'+attempt
    base='https://preview.staurusfoods.com/'+name+'/'
    opener=urllib.request.build_opener(NoRedirect)
    def get(filename,auth):
        headers={'Cache-Control':'no-cache'}
        if auth:headers['Authorization']='Basic '+token
        try:
            with opener.open(urllib.request.Request(base+filename,headers=headers),timeout=20) as response:return response.status,response.read()
        except urllib.error.HTTPError as error:return error.code,error.read()
    def operation(sftp):
        route.inspect(sftp)
        root=route.HOME+'/preview-site/'+name
        try:sftp.lstat(root)
        except FileNotFoundError:pass
        else:raise ValueError('Probe folder exists; inspect before retry')
        sftp.mkdir(root);written=[]
        try:
            def put(name,body):
                written.append(name)
                with sftp.open(root+'/'+name,'wb') as stream:stream.write(body)
            access=('Options -Indexes\nAuthType Basic\nAuthName "Foods supplier readiness"\nAuthUserFile '+route.preview.AUTH_FILE+'\nRequire valid-user\nHeader always set Cache-Control "no-store"\nHeader always set X-Robots-Tag "noindex, nofollow, noarchive"\n').encode()
            put('.htaccess',access);put('guard.txt',b'foods-protected-readiness')
            assert get('guard.txt',False)[0]==401
            assert get('guard.txt',True)==(200,b'foods-protected-readiness')
            put('runtime.php',PROBE)
            assert get('runtime.php',False)[0]==401
            status,body=get('runtime.php',True);assert status==200
            result=json.loads(body)
            assert tuple(map(int,result['php_version'].split('.')[:2]))>=(8,1)
            assert result['curl_available'] and result['verified_tls_request_completed'] and result['anonymous_supplier_access_denied']
            result.update(scope='protected-preview runtime only; production configuration not inferred',source_commit=env.get('GITHUB_SHA'),application_writes=False,mail_sent=False,secret_values_returned=False,public_intake_changed=False)
            return result
        finally:
            for filename in reversed(written):sftp.remove(root+'/'+filename)
            sftp.rmdir(root)
    result=route.connection.main(operation)
    result['transient_probe_removed']=True
    print(json.dumps(result))
if __name__=='__main__':
    try:run()
    except Exception as error:raise SystemExit('Supplier hosting readiness failed: '+type(error).__name__)
