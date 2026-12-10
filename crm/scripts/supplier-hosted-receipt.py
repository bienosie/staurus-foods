"""One labelled hosted relay receipt; private, expiring, removable test installation."""
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import secrets
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

spec=importlib.util.spec_from_file_location('probe',Path(__file__).with_name('supplier-hosting-probe.py'))
probe=importlib.util.module_from_spec(spec);spec.loader.exec_module(probe)
route=probe.route
PROJECT='fpseihhfrkhpbmpahqgm'
ROOT=Path(__file__).resolve().parents[2]


def identity(env):
    if (env.get('GITHUB_REPOSITORY')!='bienosie/staurus-foods' or env.get('GITHUB_REF')!='refs/heads/feature/phase-2-buyer-crm'
        or env.get('FOODS_REPOSITORY_PUBLIC')!='true' or env.get('SFTP_HOST')!='ssh.gb.stackcp.com'
        or env.get('SFTP_USER')!='staurusfoods.com' or env.get('SFTP_VERIFIED_RSA_ONLY')!='true'
        or env.get('FOODS_HOSTED_RELAY_APPROVED')!='true'):
        raise ValueError('Authorised Foods test guard failed')
    run=env.get('GITHUB_RUN_ID','');attempt=env.get('GITHUB_RUN_ATTEMPT','')
    if not re.fullmatch(r'\d+',run) or not re.fullmatch(r'\d+',attempt):raise ValueError('Run identity required')
    if not re.fullmatch(r'[0-9a-f]{40}',env.get('GITHUB_SHA','')):raise ValueError('Source identity required')
    return 'supplier-receipt-'+run+'-'+attempt


def fixture(name):
    return dict(request_id=str(uuid.uuid4()),company='TEST ONLY - Foods hosted relay '+name,
        country='Nigeria',contact_name='TEST ONLY contact',contact_role='Owner',email='',telephone='+2348000000000',
        supplier_type='producer',sourcing_locations='TEST ONLY - no real supplier',commodity='Dried hibiscus flowers',
        quantity='TEST ONLY - no stock commitment',availability='TEST ONLY - no stock',contact_permission='application_follow_up',
        website='',utm_source='hosted-relay-commissioning',utm_campaign=name)


def wrapper(body,private_path,expires,browser_form=False):
    # The wrapper contains no key. Only the unchanged production handler reaches the API.
    expected=dict(body)
    if browser_form:expected.pop('request_id')
    encoded=base64.b64encode(json.dumps(expected).encode()).decode()
    code=('''<?php
declare(strict_types=1);
header('Cache-Control: no-store');
$expected=json_decode(base64_decode('%s'),true);
$actual=$_POST;
/* BROWSER_ID */
if (time()>%d || ($_SERVER['REQUEST_METHOD']??'')!=='POST' || array_diff_key($actual,$expected) || array_diff_key($expected,$actual)) {http_response_code(403);exit;}
foreach($expected as $key=>$value){
 if(!is_string($actual[$key]) || ($actual[$key]!==$value && !($key==='quantity' && $actual[$key]==='TEST ONLY - changed replay'))) {http_response_code(403);exit;}
}
/* BROWSER_LATCH */
$config=require '%s/config.php';
putenv('SF_CRM_URL=https://fpseihhfrkhpbmpahqgm.supabase.co');
putenv('SF_CRM_SECRET_KEY='.$config['key']);
putenv('SF_SUPPLIER_RATE_DIR=%s');
putenv('SF_SUPPLIER_INTAKE_ENABLED=true');
require __DIR__.'/handler.php';
'''%(encoded,expires,private_path,private_path))
    if browser_form:
        # Pin the browser-generated UUID only after every fixed field and origin passes.
        code=code.replace('/* BROWSER_ID */', "$browserId=$actual['request_id']??'';unset($actual['request_id']);\nif (($_SERVER['HTTP_ORIGIN']??'')!=='https://staurusfoods.com' || !is_string($browserId) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iD',$browserId)) {http_response_code(403);exit;}")
        latch="$lock=fopen('REAL_PRIVATE/request-id.txt','c+');if (!$lock || !flock($lock,LOCK_EX)) {http_response_code(503);exit;}\n$bound=stream_get_contents($lock,100);if ($bound==='') {if(fwrite($lock,$browserId)!==strlen($browserId) || !fflush($lock)){http_response_code(503);exit;}} elseif ($bound!==$browserId) {http_response_code(403);exit;}\nchmod('REAL_PRIVATE/request-id.txt',0600);flock($lock,LOCK_UN);fclose($lock);"
        code=code.replace('/* BROWSER_LATCH */',latch.replace('REAL_PRIVATE',private_path))
    return code.encode()


def private_config(key):
    if not re.fullmatch(r'sb_secret_[A-Za-z0-9_-]{20,200}',key):raise ValueError('Foods secret key required')
    return ("<?php return ['key'=>'"+key+"'];\n").encode()


def cleanup(sftp,public,private,auth_file=None):
    # Exact owned directory, never recursive removal and never follows a symbolic link.
    errors=[]
    for folder,names in [(private,['config.php','supplier-rate.json','.htpasswd','request-id.txt','browser-result.json']),(public,['relay.php','handler.php','guard.txt','.htaccess','supply.html','supplier-registration.js','supplier-registration.css','supplier-privacy.html'])]:
        try:attrs=sftp.lstat(folder)
        except FileNotFoundError:continue
        if not stat.S_ISDIR(attrs.st_mode):raise ValueError('Unexpected test directory type')
        for name in names:
            path=folder+'/'+name
            try:
                attrs=sftp.lstat(path)
                if not stat.S_ISREG(attrs.st_mode):raise ValueError('Unexpected test file type')
                sftp.remove(path)
            except FileNotFoundError:pass
            except Exception as error:errors.append(type(error).__name__)
        try:sftp.rmdir(folder)
        except Exception as error:errors.append(type(error).__name__)
    if auth_file:
        try:
            if not stat.S_ISREG(sftp.lstat(auth_file).st_mode):raise ValueError('Unexpected authentication file type')
            sftp.remove(auth_file)
        except FileNotFoundError:pass
        except Exception as error:errors.append(type(error).__name__)
    if errors:raise ValueError('Temporary relay cleanup incomplete')



def browser_run(env,base,user,password,body,access_only=False):
    # Browser receives only its temporary Basic credential, never DB, API or SFTP keys.
    clean={k:env[k] for k in ['PATH','HOME','LANG','CHROME_BIN'] if k in env}
    command=['node',str(ROOT/'crm/scripts/supplier-hosted-browser.mjs')]
    if access_only:command.append('--access-check')
    completed=subprocess.run(command,input=json.dumps({'base':base,'username':user,'password':password,'body':body}),text=True,capture_output=True,env=clean,timeout=150)
    result=json.loads(completed.stdout)
    if completed.returncode:
        print(json.dumps({'browser_failure':result}),flush=True)
        raise ValueError('Hosted browser access or form check failed')
    if access_only and result.get('browser_access_guard') is not True:raise ValueError('Browser access unconfirmed')
    return result

def run(env):
    name=identity(env)
    key=env.get('FOODS_SUPPLIER_SERVER_KEY','')
    config=private_config(key)
    user='foods-private-receipt';password=secrets.token_urlsafe(32)
    hashed=subprocess.run(['openssl','passwd','-apr1','-stdin'],input=password+'\n',text=True,capture_output=True,check=True).stdout.strip()
    if not hashed.startswith('$apr1$'):raise ValueError('Private test authentication unavailable')
    token=base64.b64encode((user+':'+password).encode()).decode()
    body=fixture(name)
    browser_form=env.get('FOODS_HOSTED_BROWSER_TEST')=='true'
    if browser_form:
        body.update(utm_medium='',utm_content='',utm_term='')
    public=route.HOME+('/public_html/' if browser_form else '/preview-site/')+name
    private=route.HOME+'/private-auth/'+name
    apache_private=route.APACHE+'/private-auth/'+name
    auth_file=route.HOME+'/private-auth/'+name+'.htpasswd'
    apache_auth=route.APACHE+'/private-auth/'+name+'.htpasswd'
    base=('https://staurusfoods.com/' if browser_form else 'https://preview.staurusfoods.com/')+name+'/'
    opener=urllib.request.build_opener(probe.NoRedirect)
    def request(filename,auth=True,payload=None,origin='https://staurusfoods.com'):
        headers={'Cache-Control':'no-cache'}
        if auth:headers['Authorization']='Basic '+token
        data=None
        if payload is not None:
            headers.update({'Origin':origin,'Content-Type':'application/x-www-form-urlencoded'})
            data=urllib.parse.urlencode(payload).encode()
        try:
            with opener.open(urllib.request.Request(base+filename,headers=headers,data=data),timeout=20) as r:result=(r.status,r.read(20000))
        except urllib.error.HTTPError as error:result=(error.code,error.read(20000))
        print(json.dumps({'hosted_check':filename,'authenticated':auth,'method':'POST' if data else 'GET','http_status':result[0]}),flush=True)
        return result
    def operation(sftp):
        route.inspect(sftp)
        prior=env.get('FOODS_PRIOR_RECEIPT_RUN','')
        if prior:
            if not re.fullmatch(r'\d+',prior):raise ValueError('Invalid prior run')
            for old in [route.HOME+'/preview-site/supplier-receipt-'+prior+'-1',route.HOME+'/public_html/supplier-receipt-'+prior+'-1',route.HOME+'/private-auth/supplier-receipt-'+prior+'-1',route.HOME+'/private-auth/supplier-receipt-'+prior+'-1.htpasswd']:
                try:sftp.lstat(old)
                except FileNotFoundError:continue
                raise ValueError('Prior temporary directory needs reconciliation')
            print(json.dumps({'prior_run':prior,'prior_temporary_directories_absent':True}),flush=True)
        for path in [public,private,auth_file]:
            try:sftp.lstat(path)
            except FileNotFoundError:continue
            raise ValueError('Test directory already exists; inspect before retry')
        sftp.mkdir(private,0o700)
        try:
            sftp.chmod(private,0o700)
            sftp.mkdir(public,0o755)
            def put(path,data):
                with sftp.open(path,'wx') as f:
                    sftp.chmod(path,0o600 if path.startswith(private+'/') else 0o644);f.write(data)
                with sftp.open(path,'rb') as f:actual=f.read()
                if hashlib.sha256(actual).digest()!=hashlib.sha256(data).digest():raise ValueError('Uploaded bytes differ')
            access=('Options -Indexes\nAuthType Basic\nAuthName "Foods private relay test"\nAuthUserFile '+apache_auth+'\nRequire valid-user\nHeader always set Cache-Control "no-store"\nHeader always set X-Robots-Tag "noindex, nofollow, noarchive"\n<Files "handler.php">\nRequire all denied\n</Files>\n').encode()
            put(auth_file,(user+':'+hashed+'\n').encode())
            put(public+'/.htaccess',access);put(public+'/guard.txt',b'foods-protected-relay')
            assert request('guard.txt',False)[0]==401
            assert request('guard.txt')==(200,b'foods-protected-relay')
            if browser_form:browser_run(env,base,user,password,body,access_only=True)
            put(private+'/config.php',config)
            assert sftp.lstat(private+'/config.php').st_mode & 0o777==0o600
            put(public+'/handler.php',(ROOT/'site/api/supplier.php').read_bytes())
            put(public+'/relay.php',wrapper(body,apache_private,int(time.time())+600,browser_form))
            if browser_form:
                html=(ROOT/'site/supply.html').read_text().replace('assets/supplier-registration.', 'supplier-registration.').replace('action="api/supplier.php"','action="relay.php"')
                put(public+'/supply.html',html.encode())
                for asset in ['supplier-registration.js','supplier-registration.css']:
                    put(public+'/'+asset,(ROOT/'site/assets'/asset).read_bytes())
                put(public+'/supplier-privacy.html',(ROOT/'site/supplier-privacy.html').read_bytes())
            assert request('relay.php',False,body)[0]==401
            assert request('handler.php',True,body)[0]==403
            assert request('relay.php',True,{**body,'company':'Unexpected supplier'})[0]==403
            assert request('relay.php',True,body,'https://evil.invalid')[0]==403
            browser_result={}
            if browser_form:
                assert request('supply.html')[0]==200, 'Authenticated form must load'
                assert request('supply.html?'+urllib.parse.urlencode({'utm_source':body['utm_source'],'utm_campaign':body['utm_campaign']}))[0]==200, 'Attributed form must load'
                assert request('supplier-registration.js')[0]==200, 'Authenticated module must load'
                browser_result=browser_run(env,base,user,password,body)
                body['request_id']=browser_result['request_id']
                if not re.fullmatch(r'[0-9a-f-]{36}',body['request_id']):raise ValueError('Invalid browser reference')
            # A timeout is uncertain. Leave the labelled receipt for staff reconciliation.
            for _ in range(2):
                status,raw=request('relay.php',True,body)
                result=json.loads(raw)
                assert status==200 and result.get('success') is True and result.get('reference')==body['request_id']
            assert request('relay.php',True,{**body,'quantity':'TEST ONLY - changed replay'})[0]==409
            return {'project_ref':PROJECT,'source_commit':env['GITHUB_SHA'],'run_id':env['GITHUB_RUN_ID'],
                'request_id':body['request_id'],'test_company':body['company'],'campaign':name,
                'hosted_receipt':True,'exact_retry_same_receipt':True,'changed_replay_denied':True,
                'anonymous_access_denied':True,'unexpected_payload_denied':True,'handler_direct_access_denied':True,
                'production_handler_unchanged':True,'real_supabase_key_gateway':True,
                'public_intake_enabled':False,'mail_sent':False,'payment_automation':False,'synthetic_only':True,
                'browser_form_tested':browser_form,'browser_result':browser_result,'owner_session_review_tested':False}
        finally:
            cleanup(sftp,public,private,auth_file)
            print(json.dumps({'run_id':env['GITHUB_RUN_ID'],'temporary_directories_removed':True}),flush=True)
    result=route.connection.main(operation)
    result['temporary_public_and_private_files_removed']=True
    target=Path(env['FOODS_HOSTED_RECEIPT_PATH'])
    with open(target,'x',opener=lambda p,f:os.open(p,f,0o600)) as f:json.dump(result,f)
    print(json.dumps(result))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Foods hosted receipt failed: '+type(error).__name__)
