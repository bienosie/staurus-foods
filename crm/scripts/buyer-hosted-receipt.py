"""One bounded synthetic buyer receipt through unchanged hosted PHP and the real gateway."""
import base64
import importlib.util
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

spec=importlib.util.spec_from_file_location('buyer_release',Path(__file__).with_name('release-buyer-paused.py'))
release=importlib.util.module_from_spec(spec);spec.loader.exec_module(release)
base=release.base;route=release.route

def identity(env):
    release.identity({**env,'FOODS_PAUSED_BUYER_RELEASE':'true'})
    if env.get('FOODS_BUYER_HOSTED_TEST')!='true':raise ValueError('Bounded buyer test required')
    if not re.fullmatch(r'\d+',env.get('GITHUB_RUN_ATTEMPT','')):raise ValueError('Attempt identity required')
    return 'buyer-receipt-'+env['GITHUB_RUN_ID']+'-'+env['GITHUB_RUN_ATTEMPT']

def fixture(name):
    return dict(request_id=str(uuid.uuid4()),name='TEST ONLY contact',company='TEST ONLY - Foods '+name,
        email='buyer@example.invalid',destination='United Kingdom',commodity='Dried hibiscus flowers',
        quantity='TEST ONLY - no purchase',type='Product quotation',requirements='TEST ONLY - commissioning, not a commercial enquiry. Close after verification.',
        privacy_confirmation='Accepted',submitted_at='1',website='',utm_source='hosted-buyer-commissioning',utm_campaign=name)

def wrapper(body,private,expires):
    encoded=base64.b64encode(json.dumps(body).encode()).decode()
    return ('''<?php
declare(strict_types=1);
header('Cache-Control: no-store');
$expected=json_decode(base64_decode('%s'),true);$actual=$_POST;
if(time()>%d || ($_SERVER['REQUEST_METHOD']??'')!=='POST' || array_diff_key($actual,$expected) || array_diff_key($expected,$actual)){http_response_code(403);exit;}
foreach($expected as $key=>$value){if(!is_string($actual[$key]) || ($actual[$key]!==$value && !($key==='quantity' && $actual[$key]==='TEST ONLY - changed replay'))){http_response_code(403);exit;}}
$config=require '%s/config.php';
putenv('SF_CRM_ENABLED=true');putenv('SF_CRM_URL=https://fpseihhfrkhpbmpahqgm.supabase.co');
putenv('SF_CRM_SECRET_KEY='.$config['key']);putenv('SF_BUYER_RATE_DIR=%s');
require __DIR__.'/handler.php';
'''%(encoded,expires,private,private)).encode()

def cleanup(sftp,public,private,auth_file=None):
    errors=[]
    for folder,names in [(public+'/api',['enquiry.php','handler.php','buyer-config.php','crm.php']),(public,['guard.txt','.htaccess']),(private,['config.php','buyer-rate.json','.htpasswd'])]:
        try:
            if not stat.S_ISDIR(sftp.lstat(folder).st_mode) or sftp.normalize(folder)!=folder:raise ValueError('Unsafe cleanup directory')
        except FileNotFoundError:continue
        except Exception as error:errors.append(type(error).__name__);continue
        for filename in names:
            try:
                path=folder+'/'+filename
                if base.read(sftp,path,True) is not None:sftp.remove(path)
            except Exception as error:errors.append(type(error).__name__)
        try:sftp.rmdir(folder)
        except Exception as error:errors.append(type(error).__name__)
    if auth_file:
        try:
            if base.read(sftp,auth_file,True) is not None:sftp.remove(auth_file)
        except Exception as error:errors.append(type(error).__name__)
    if errors:raise ValueError('Temporary buyer files need reconciliation')

def run(env):
    name=identity(env);body=fixture(name)
    user='foods-buyer-test';password=secrets.token_urlsafe(32)
    hashed=subprocess.run(['openssl','passwd','-apr1','-stdin'],input=password+'\n',text=True,capture_output=True,check=True).stdout.strip()
    if not hashed.startswith('$apr1$'):raise ValueError('Temporary authentication failed')
    token=base64.b64encode((user+':'+password).encode()).decode()
    public=route.HOME+'/public_html/'+name;private=route.HOME+'/private-auth/'+name
    apache_private=route.APACHE+'/private-auth/'+name;url='https://staurusfoods.com/'+name+'/'
    # Apache Basic authentication runs separately from owner-executed PHP. Its
    # temporary hash file uses the established private-auth parent, not the 0700
    # PHP credential directory. It contains no API key or plaintext password.
    auth_file=route.HOME+'/private-auth/'+name+'.htpasswd'
    apache_auth=route.APACHE+'/private-auth/'+name+'.htpasswd'
    opener=urllib.request.build_opener(base.guard.receipt.probe.NoRedirect)
    stage='scope'
    def progress(value):
        nonlocal stage
        stage=value;print(json.dumps({'buyer_hosted_stage':stage}),flush=True)
    def request(path,auth=True,payload=None,origin='https://staurusfoods.com'):
        headers={'Cache-Control':'no-cache'}
        if auth:headers['Authorization']='Basic '+token
        if payload is not None:headers.update({'Content-Type':'application/x-www-form-urlencoded','Origin':origin})
        req=urllib.request.Request(url+path,headers=headers,data=urllib.parse.urlencode(payload).encode() if payload is not None else None)
        try:
            with opener.open(req,timeout=20) as r:return r.status,r.read(20000)
        except urllib.error.HTTPError as error:return error.code,error.read(20000)
    def operation(sftp):
        progress('hosting-identity')
        route.inspect(sftp);buyer_before=release.disabled(sftp);supplier_before=release.supplier_snapshot(sftp)
        prior=env.get('FOODS_PRIOR_BUYER_RUN','')
        if prior:
            if not re.fullmatch(r'\d+',prior):raise ValueError('Invalid prior run')
            for old in [route.HOME+'/public_html/buyer-receipt-'+prior+'-1',route.HOME+'/private-auth/buyer-receipt-'+prior+'-1',route.HOME+'/private-auth/buyer-receipt-'+prior+'-1.htpasswd']:
                try:sftp.lstat(old)
                except FileNotFoundError:continue
                raise ValueError('Prior test directory needs reconciliation')
            progress('prior-temporary-directories-absent')
        paused=release.bundle()
        for path,data in paused.items():
            progress('paused-file-'+path)
            if base.read(sftp,route.HOME+'/public_html/'+path)!=data:raise ValueError('Paused buyer release differs')
        progress('paused-public-http')
        release.verify_http(paused)
        for path in [public,private,auth_file]:
            try:sftp.lstat(path)
            except FileNotFoundError:continue
            raise ValueError('Prior test installation needs reconciliation')
        sftp.mkdir(private,0o700);sftp.chmod(private,0o700)
        try:
            progress('temporary-install')
            sftp.mkdir(public,0o755)
            sftp.mkdir(public+'/api',0o755)
            base.write_new(sftp,auth_file,(user+':'+hashed+'\n').encode(),0o644)
            access=('Options -Indexes\nAuthType Basic\nAuthName "Foods private buyer test"\nAuthUserFile '+apache_auth+'\nRequire valid-user\nHeader always set Cache-Control "no-store"\nHeader always set X-Robots-Tag "noindex, nofollow, noarchive"\n<Files "handler.php">\nRequire all denied\n</Files>\n').encode()
            base.write_new(sftp,public+'/.htaccess',access,0o644)
            base.write_new(sftp,public+'/guard.txt',b'Foods private buyer test',0o644)
            progress('temporary-authentication')
            anonymous=request('guard.txt',False);authenticated=request('guard.txt')
            print(json.dumps({'anonymous_status':anonymous[0],'authenticated_status':authenticated[0]}),flush=True)
            if anonymous[0]!=401 or authenticated!=(200,b'Foods private buyer test'):raise ValueError('Temporary access guard failed')
            key=json.loads(buyer_before)['server_key']
            base.write_new(sftp,private+'/config.php',base.guard.receipt.private_config(key),0o600)
            for source,target in [('enquiry.php','handler.php'),('buyer-config.php','buyer-config.php'),('crm.php','crm.php')]:
                base.write_new(sftp,public+'/api/'+target,(release.ROOT/'site/api'/source).read_bytes(),0o644)
            base.write_new(sftp,public+'/api/enquiry.php',wrapper(body,apache_private,int(time.time())+600),0o644)
            progress('temporary-access-checks')
            for path,auth,payload,origin,expected in [
                ('api/enquiry.php',False,body,'https://staurusfoods.com',401),
                ('api/handler.php',True,body,'https://staurusfoods.com',403),
                ('api/enquiry.php',True,{**body,'company':'unexpected'},'https://staurusfoods.com',403),
                ('api/enquiry.php',True,body,'https://evil.invalid',403)]:
                if request(path,auth,payload,origin)[0]!=expected:raise ValueError('Hosted access guard failed')
            # Both successful attempts notify only the existing Staurus inbox. The
            # same clearly labelled synthetic reference distinguishes retry alerts.
            for attempt in range(2):
                progress('synthetic-receipt-'+str(attempt+1))
                status,raw=request('api/enquiry.php',payload=body);value=json.loads(raw)
                if status!=200 or value.get('success') is not True or value.get('reference')!=body['request_id']:raise ValueError('Hosted receipt unconfirmed; reconcile before retry')
            status,raw=request('api/enquiry.php',payload={**body,'quantity':'TEST ONLY - changed replay'})
            progress('changed-replay-check')
            if status!=409 or json.loads(raw).get('reference')!=body['request_id']:raise ValueError('Changed replay was not rejected')
            if release.disabled(sftp)!=buyer_before or release.supplier_snapshot(sftp)!=supplier_before:raise ValueError('Public intake state changed independently')
            release.verify_http(paused)
            return dict(project_ref='fpseihhfrkhpbmpahqgm',source_commit=env['GITHUB_SHA'],run_id=env['GITHUB_RUN_ID'],
                request_id=body['request_id'],campaign=name,hosted_receipt=True,exact_retry_same_receipt=True,changed_replay_denied=True,
                anonymous_and_direct_handler_access_denied=True,unexpected_payload_and_origin_denied=True,
                production_php_unchanged=True,real_supabase_gateway=True,buyer_public_intake_enabled=False,supplier_intake_unchanged=True,
                synthetic_only=True,internal_mail_attempts=2,external_prospect_messages_sent=False,temporary_files_removed=True)
        finally:
            cleanup(sftp,public,private,auth_file)
            print(json.dumps({'temporary_buyer_files_removed':True}),flush=True)
    try:result=route.connection.main(operation)
    except Exception as error:
        print(json.dumps({'failed_stage':stage,'failure_type':type(error).__name__}),flush=True)
        raise
    with open(env['FOODS_HOSTED_RECEIPT_PATH'],'x',opener=lambda p,f:os.open(p,f,0o600)) as f:json.dump(result,f)
    print(json.dumps(result))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Hosted buyer check stopped: '+type(error).__name__)
