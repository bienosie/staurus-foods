"""Release the buyer queue route paused, retaining exact private rollback copies."""
import importlib.util
import json
import os
from pathlib import Path
import re
import stat

def module(name, filename):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(filename))
    result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result

base=module('supplier_release','release-supplier-paused.py')
settings=module('buyer_settings','prepare-buyer-private-config.py')
route=base.route
ROOT=base.ROOT
# The paused handler is installed before its adapter changes. Reverse order restores
# the legacy adapter before restoring the legacy handler.
FILES=['enquire.html','api/buyer-config.php','api/enquiry.php','api/crm.php','assets/main.js','privacy.html']
PAUSED='Buyer submissions are temporarily paused while we complete the new enquiry service. Please contact info@staurusfoods.com. If an earlier enquiry is unconfirmed, keep its reference.'

def identity(env):
    expected={'GITHUB_REPOSITORY':'bienosie/staurus-foods','GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm',
        'FOODS_REPOSITORY_PUBLIC':'true','SFTP_HOST':'ssh.gb.stackcp.com','SFTP_USER':'staurusfoods.com',
        'SFTP_VERIFIED_RSA_ONLY':'true','FOODS_PAUSED_BUYER_RELEASE':'true'}
    if any(env.get(k)!=v for k,v in expected.items()):raise ValueError('Paused buyer release scope refused')
    if not re.fullmatch(r'[0-9a-f]{40}',env.get('GITHUB_SHA','')) or not re.fullmatch(r'\d+',env.get('GITHUB_RUN_ID','')):raise ValueError('Release identity required')

def bundle():
    data={name:(ROOT/'site'/name).read_bytes() for name in FILES}
    html,count=re.subn(r'<form\b[^>]*id="buyer-form"[^>]*>.*?</form>',
        '<div class="form"><p role="status">'+PAUSED+'</p><p><a href="mailto:info@staurusfoods.com">Email Staurus Foods</a></p></div>',
        data['enquire.html'].decode(),flags=re.S)
    if count!=1:raise ValueError('Buyer form boundary changed')
    data['enquire.html']=html.encode()
    return data

def config(sftp):
    folder=route.HOME+'/private-auth/foods-buyer-live'
    base.directory(sftp,folder,0o700);base.directory(sftp,folder+'/rate',0o700)
    path=folder+'/config.json';raw=base.read(sftp,path);value=json.loads(raw)
    if stat.S_IMODE(sftp.lstat(path).st_mode)!=0o600 or len(raw)>4096 or not isinstance(value,dict) or set(value)!={'schema_version','enabled','project_ref','server_key'} or type(value['schema_version']) is not int or value['schema_version']!=1 or type(value['enabled']) is not bool or value['project_ref']!='fpseihhfrkhpbmpahqgm' or not isinstance(value['server_key'],str) or not re.fullmatch(r'sb_secret_[A-Za-z0-9_-]{20,200}',value['server_key']):raise ValueError('Unexpected buyer configuration')
    return raw,value

def disabled(sftp):
    raw,value=config(sftp)
    if value['enabled']:raise ValueError('Buyer capture must be paused')
    return raw

def supplier_snapshot(sftp):
    raw,value=settings.supplier_snapshot(sftp)
    if value['enabled'] is not True:raise ValueError('Supplier intake must remain open')
    files={name:base.read(sftp,route.HOME+'/public_html/'+name) for name in base.FILES}
    return raw,files

def config_probe(sftp,env):
    folder=route.HOME+'/preview-site/buyer-config-check-'+env['GITHUB_RUN_ID']
    url='https://preview.staurusfoods.com/buyer-config-check-'+env['GITHUB_RUN_ID']+'/'
    user=env.get('PREVIEW_HTTP_USER') or 'staurus-preview';password=env.get('PREVIEW_HTTP_PASSWORD','')
    if not password:raise ValueError('Existing preview authentication required')
    if base.read(sftp,folder,True) is not None:raise ValueError('Existing probe needs reconciliation')
    sftp.mkdir(folder,0o755)
    try:
        base.write_new(sftp,folder+'/.htaccess',base.guard.access_file(),0o644)
        base.write_new(sftp,folder+'/guard.txt',b'Foods buyer config check',0o644)
        if base.http(url+'guard.txt')[0]!=401 or base.http(url+'guard.txt',user,password)!=(200,b'Foods buyer config check'):raise ValueError('Probe access guard failed')
        code=("<?php header('Content-Type: application/json');header('Cache-Control: no-store');require '"+route.APACHE+"/public_html/api/buyer-config.php';$c=sf_buyer_config();echo json_encode(['mode'=>$c['mode'],'fixed_project'=>($c['url']??'')==='https://fpseihhfrkhpbmpahqgm.supabase.co','private_key_loaded'=>str_starts_with($c['secret']??'','sb_secret_'),'rate_directory_private'=>is_dir($c['rate_dir']??'') && ((fileperms($c['rate_dir'])&0777)===0700)]);").encode()
        base.write_new(sftp,folder+'/check.php',code,0o644)
        status,raw=base.http(url+'check.php',user,password)
        value=json.loads(raw)
        if status!=200 or value!={'mode':'paused','fixed_project':True,'private_key_loaded':True,'rate_directory_private':True}:raise ValueError('Hosted private buyer configuration differs')
        return value
    finally:
        for name in ['check.php','guard.txt','.htaccess']:
            path=folder+'/'+name
            if base.read(sftp,path,True) is not None:sftp.remove(path)
        sftp.rmdir(folder)

def verify_http(data):
    for name in FILES:
        if name.startswith('api/') and name!='api/enquiry.php':continue
        status,raw=base.http('https://staurusfoods.com/'+name)
        if name=='api/enquiry.php':
            if status!=405 or json.loads(raw)!=dict(success=False,message='This endpoint accepts enquiry submissions only.'):raise ValueError('Buyer GET contract failed')
        elif (status,raw)!=(200,data[name]):raise ValueError('Hosted buyer asset differs')
    status,raw=base.http('https://staurusfoods.com/api/enquiry.php',post=True)
    if status!=503 or json.loads(raw)!=dict(success=False,message='Buyer submissions are temporarily paused. If an earlier enquiry is unconfirmed, keep its reference and contact info@staurusfoods.com.'):raise ValueError('Buyer pause not confirmed')

def deploy(sftp,env):
    identity(env);route.inspect(sftp);buyer_before=disabled(sftp);supplier_before=supplier_snapshot(sftp)
    public=route.HOME+'/public_html'
    for folder in [public,public+'/api',public+'/assets']:base.directory(sftp,folder)
    data=bundle();old={name:base.read(sftp,public+'/'+name,True) for name in FILES}
    backups=route.HOME+'/private-auth/foods-buyer-releases'
    try:sftp.lstat(backups)
    except FileNotFoundError:sftp.mkdir(backups,0o700);sftp.chmod(backups,0o700)
    base.directory(sftp,backups,0o700)
    release=backups+'/'+env['GITHUB_SHA']
    try:sftp.lstat(release)
    except FileNotFoundError:pass
    else:raise ValueError('Existing release needs reconciliation')
    sftp.mkdir(release,0o700);sftp.chmod(release,0o700)
    manifest={'source_commit':env['GITHUB_SHA'],'run_id':env['GITHUB_RUN_ID'],'files':{name:{'old_sha256':base.digest(old[name]) if old[name] is not None else None,'new_sha256':base.digest(data[name]),'backup_file':str(i)+'.previous' if old[name] is not None else None} for i,name in enumerate(FILES)}}
    for i,name in enumerate(FILES):
        if old[name] is not None:base.write_new(sftp,release+'/'+str(i)+'.previous',old[name],0o600)
    base.write_new(sftp,release+'/manifest.json',(json.dumps(manifest,indent=2)+'\n').encode(),0o600)
    for i,name in enumerate(FILES):
        if old[name] is not None and base.read(sftp,release+'/'+str(i)+'.previous')!=old[name]:raise ValueError('Rollback backup differs')
    changed=[]
    def invariant():
        if disabled(sftp)!=buyer_before or supplier_snapshot(sftp)!=supplier_before:raise ValueError('Intake state changed independently')
    def install():
        invariant()
        for name in FILES:
            changed.append(name);base.replace(sftp,public+'/'+name,data[name],old[name],env['GITHUB_RUN_ID'])
    def rollback():
        for name in reversed(changed[:]):
            path=public+'/'+name;current=base.read(sftp,path,True)
            if current==old[name]:changed.remove(name);continue
            if current!=data[name]:raise ValueError('Concurrent change requires reconciliation')
            if old[name] is None:sftp.remove(path)
            else:base.replace(sftp,path,old[name],data[name],env['GITHUB_RUN_ID'])
            if base.read(sftp,path,True)!=old[name]:raise ValueError('Rollback differs')
            changed.remove(name)
    try:
        install();verify_http(data);probe=config_probe(sftp,env);invariant()
        rollback()
        for name in FILES:
            if base.read(sftp,public+'/'+name,True)!=old[name]:raise ValueError('Original release not restored')
        install();verify_http(data);invariant()
        result={'source_commit':env['GITHUB_SHA'],'run_id':env['GITHUB_RUN_ID'],'status':'released-paused','files':manifest['files'],
            'hosted_config':probe,'rollback_to_original_verified':True,'temporary_probe_removed':True,
            'supplier_files_and_configuration_unchanged':True,'supplier_intake_enabled':True,'buyer_intake_enabled':False,
            'applications_submitted':0,'database_accessed_by_release':False,'incremental_service_cost_usd':0}
        base.write_new(sftp,release+'/receipt.json',(json.dumps(result,indent=2)+'\n').encode(),0o600)
        return result
    except BaseException:
        rollback();raise

def run(env):
    identity(env)
    print(json.dumps(route.connection.main(lambda sftp:deploy(sftp,env))))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Paused buyer release stopped: '+type(error).__name__)
