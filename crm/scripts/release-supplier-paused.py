"""Release only five supplier files, with intake off and checksum-verified rollback."""
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import urllib.error
import urllib.request

spec=importlib.util.spec_from_file_location('guard',Path(__file__).with_name('prepare-owner-browser-guard.py'))
guard=importlib.util.module_from_spec(spec);spec.loader.exec_module(guard)
route=guard.receipt.route
ROOT=Path(__file__).resolve().parents[2]
FILES=['assets/supplier-registration.css','assets/supplier-registration.js','supplier-privacy.html','api/supplier.php','supply.html']
PAUSED='Supplier registration is opening soon. Please contact info@staurusfoods.com about supplying to us.'

def digest(data):return hashlib.sha256(data).hexdigest()

def identity(env):
    expected={'GITHUB_REPOSITORY':'bienosie/staurus-foods','GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm',
        'FOODS_REPOSITORY_PUBLIC':'true','SFTP_HOST':'ssh.gb.stackcp.com','SFTP_USER':'staurusfoods.com',
        'SFTP_VERIFIED_RSA_ONLY':'true','FOODS_PAUSED_SUPPLIER_RELEASE':'true'}
    if any(env.get(k)!=v for k,v in expected.items()):raise ValueError('Paused Foods release guard failed')
    if not re.fullmatch(r'[0-9a-f]{40}',env.get('GITHUB_SHA','')) or not re.fullmatch(r'\d+',env.get('GITHUB_RUN_ID','')):raise ValueError('Release identity required')

def bundle():
    result={name:(ROOT/'site'/name).read_bytes() for name in FILES}
    html=result['supply.html'].decode()
    start='<form id="supplier-application" action="api/supplier.php" method="post">'
    if html.count(start)!=1:raise ValueError('Supplier form boundary changed')
    html=html.replace(start,'<p role="status">'+PAUSED+'</p>\n      '+start.replace(' method="post"',' hidden method="post"'))
    html=html.replace('    <script type="module" src="assets/supplier-registration.js"></script>\n','')
    result['supply.html']=html.encode()
    return result

def directory(sftp,path,mode=None):
    attrs=sftp.lstat(path)
    if not stat.S_ISDIR(attrs.st_mode) or sftp.normalize(path)!=path or (mode is not None and stat.S_IMODE(attrs.st_mode)!=mode):raise ValueError('Unsafe directory')

def read(sftp,path,missing=False):
    try:attrs=sftp.lstat(path)
    except FileNotFoundError:
        if missing:return None
        raise
    if not stat.S_ISREG(attrs.st_mode) or attrs.st_size>1048576:raise ValueError('Unsafe release file')
    with sftp.open(path,'rb') as f:
        data=f.read(1048577)
    if len(data)>1048576:raise ValueError('Oversize release file')
    return data

def write_new(sftp,path,data,mode):
    with sftp.open(path,'wx') as f:sftp.chmod(path,mode);f.write(data)
    if read(sftp,path)!=data or stat.S_IMODE(sftp.lstat(path).st_mode)!=mode:raise ValueError('Uploaded bytes or permissions differ')

def disabled(sftp):
    folder=route.HOME+'/private-auth/foods-supplier-live'
    directory(sftp,folder,0o700);directory(sftp,folder+'/rate',0o700)
    path=folder+'/config.json';data=json.loads(read(sftp,path))
    if stat.S_IMODE(sftp.lstat(path).st_mode)!=0o600 or data.get('enabled') is not False or data.get('project_ref')!='fpseihhfrkhpbmpahqgm' or data.get('schema_version')!=1:raise ValueError('Intake must remain disabled')

def replace(sftp,path,data,expected,tag):
    if read(sftp,path,True)!=expected:raise ValueError('Concurrent release change; refusing overwrite')
    temp=path+'.foods-'+tag
    write_new(sftp,temp,data,0o644)
    try:
        if read(sftp,path,True)!=expected:raise ValueError('Concurrent release change')
        sftp.posix_rename(temp,path)
    finally:
        if read(sftp,temp,True) is not None:sftp.remove(temp)
    if read(sftp,path)!=data:raise ValueError('Release readback differs')

def http(url,user=None,password=None,post=False):
    headers={'Cache-Control':'no-cache'}
    if user:headers['Authorization']='Basic '+base64.b64encode((user+':'+password).encode()).decode()
    if post:headers.update({'Content-Type':'application/x-www-form-urlencoded','Origin':'https://staurusfoods.com'})
    opener=urllib.request.build_opener(guard.receipt.probe.NoRedirect)
    request=urllib.request.Request(url,headers=headers,data=b'' if post else None)
    try:
        with opener.open(request,timeout=25) as r:return r.status,r.read(1048577)
    except urllib.error.HTTPError as error:return error.code,error.read(1048577)

def hosted_config_probe(sftp,env):
    folder=route.HOME+'/preview-site/supplier-config-check-'+env['GITHUB_RUN_ID']
    base='https://preview.staurusfoods.com/supplier-config-check-'+env['GITHUB_RUN_ID']+'/'
    try:sftp.lstat(folder)
    except FileNotFoundError:pass
    else:raise ValueError('Prior config probe needs reconciliation')
    user=env.get('PREVIEW_HTTP_USER','staurus-preview');password=env.get('PREVIEW_HTTP_PASSWORD','')
    if not password:raise ValueError('Existing preview authentication required')
    sftp.mkdir(folder,0o755)
    try:
        write_new(sftp,folder+'/.htaccess',guard.access_file(),0o644)
        write_new(sftp,folder+'/guard.txt',b'Private configuration check',0o644)
        if http(base+'guard.txt')[0]!=401 or http(base+'guard.txt',user,password)!=(200,b'Private configuration check'):raise ValueError('Protected probe access failed')
        disabled(sftp)
        write_new(sftp,folder+'/handler.php',(ROOT/'site/api/supplier.php').read_bytes(),0o644)
        code=b'''<?php
header('Content-Type: application/json');header('Cache-Control: no-store');
$_SERVER['REQUEST_METHOD']='POST';$_POST=[];
putenv('SF_SUPPLIER_INTAKE_ENABLED=true');
ob_start(function($output){$body=json_decode($output,true);return json_encode([
 'intake_paused'=>getenv('SF_SUPPLIER_INTAKE_ENABLED')==='false',
 'fixed_project'=>getenv('SF_CRM_URL')==='https://fpseihhfrkhpbmpahqgm.supabase.co',
 'private_key_loaded'=>str_starts_with((string)getenv('SF_CRM_SECRET_KEY'),'sb_secret_'),
 'http_status'=>http_response_code(),'success'=>$body['success']??null,
 'message'=>$body['message']??null]);});
require __DIR__.'/handler.php';
'''
        write_new(sftp,folder+'/check.php',code,0o644)
        status,raw=http(base+'check.php',user,password)
        response=json.loads(raw)
        if status!=503 or response!={'intake_paused':True,'fixed_project':True,'private_key_loaded':True,'http_status':503,'success':False,'message':'Supplier registration is not open yet. Please contact info@staurusfoods.com.'}:raise ValueError('Hosted private config pause failed')
        return response
    finally:
        for name in ['check.php','handler.php','guard.txt','.htaccess']:
            path=folder+'/'+name
            if read(sftp,path,True) is not None:sftp.remove(path)
        sftp.rmdir(folder)

def verify_http(data):
    for name in FILES:
        status,raw=http('https://staurusfoods.com/'+name)
        if name=='api/supplier.php':
            if status!=405 or json.loads(raw).get('success') is not False:raise ValueError('Hosted handler GET contract failed')
        elif status!=200 or raw!=data[name]:raise ValueError('Hosted release bytes differ')
    status,raw=http('https://staurusfoods.com/api/supplier.php',post=True)
    if status!=503 or json.loads(raw)!={'success':False,'message':'Supplier registration is not open yet. Please contact info@staurusfoods.com.','reference':None}:raise ValueError('Public paused POST failed')

def deploy(sftp,env):
    identity(env);route.inspect(sftp);disabled(sftp)
    public=route.HOME+'/public_html'
    for folder in [public,public+'/api',public+'/assets']:directory(sftp,folder)
    data=bundle();old={name:read(sftp,public+'/'+name,True) for name in FILES}
    backups=route.HOME+'/private-auth/foods-supplier-releases'
    try:sftp.lstat(backups)
    except FileNotFoundError:sftp.mkdir(backups,0o700);sftp.chmod(backups,0o700)
    directory(sftp,backups,0o700)
    release=backups+'/'+env['GITHUB_SHA']
    try:sftp.lstat(release)
    except FileNotFoundError:pass
    else:raise ValueError('Existing release receipt needs reconciliation')
    sftp.mkdir(release,0o700);sftp.chmod(release,0o700)
    manifest={'source_commit':env['GITHUB_SHA'],'run_id':env['GITHUB_RUN_ID'],'files':{name:{'old_sha256':digest(old[name]) if old[name] is not None else None,'new_sha256':digest(data[name]),'backup_file':str(i)+'.previous' if old[name] is not None else None} for i,name in enumerate(FILES)}}
    for i,name in enumerate(FILES):
        if old[name] is not None:write_new(sftp,release+'/'+str(i)+'.previous',old[name],0o600)
    write_new(sftp,release+'/manifest.json',(json.dumps(manifest,indent=2)+'\n').encode(),0o600)
    # Verify the complete private backup before changing any public file.
    for i,name in enumerate(FILES):
        if old[name] is not None and read(sftp,release+'/'+str(i)+'.previous')!=old[name]:raise ValueError('Backup differs')
    probe=hosted_config_probe(sftp,env)
    changed=[]
    def install():
        disabled(sftp)
        for name in FILES:
            changed.append(name)
            replace(sftp,public+'/'+name,data[name],old[name],env['GITHUB_RUN_ID'])
    def rollback():
        for name in reversed(changed[:]):
            path=public+'/'+name
            current=read(sftp,path,True)
            if current==old[name]:changed.remove(name);continue
            if current!=data[name]:raise ValueError('Changed release requires manual reconciliation')
            if old[name] is None:sftp.remove(path)
            else:replace(sftp,path,old[name],data[name],env['GITHUB_RUN_ID'])
            if read(sftp,path,True)!=old[name]:raise ValueError('Rollback differs')
            changed.remove(name)
    try:
        install();verify_http(data)
        rollback()
        for name in FILES:
            if read(sftp,public+'/'+name,True)!=old[name]:raise ValueError('Original files not restored')
        install();verify_http(data);disabled(sftp)
    except BaseException:
        rollback()
        raise
    result={'source_commit':env['GITHUB_SHA'],'run_id':env['GITHUB_RUN_ID'],'status':'released-paused',
        'files':manifest['files'],'hosted_config':probe,'temporary_probe_removed':True,
        'rollback_to_original_verified':True,'final_paused_release_verified':True,'public_intake_enabled':False,
        'applications_submitted':0,'database_accessed_by_release':False,'incremental_service_cost_usd':0}
    write_new(sftp,release+'/receipt.json',(json.dumps(result,indent=2)+'\n').encode(),0o600)
    return result

def run(env):
    identity(env)
    print(json.dumps(route.connection.main(lambda sftp:deploy(sftp,env))))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Paused Foods release stopped: '+type(error).__name__)
