"""Open a reviewed paused release, or pause it without changing database records."""
import importlib.util
import json
import os
from pathlib import Path
import re
import stat

spec=importlib.util.spec_from_file_location('release',Path(__file__).with_name('release-supplier-paused.py'))
release=importlib.util.module_from_spec(spec);spec.loader.exec_module(release)
route=release.route

def identity(env):
    expected={'GITHUB_REPOSITORY':'bienosie/staurus-foods','GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm',
        'FOODS_REPOSITORY_PUBLIC':'true','SFTP_HOST':'ssh.gb.stackcp.com','SFTP_USER':'staurusfoods.com','SFTP_VERIFIED_RSA_ONLY':'true'}
    if any(env.get(k)!=v for k,v in expected.items()):raise ValueError('Foods control scope refused')
    if env.get('FOODS_INTAKE_ACTION') not in ['open','pause']:raise ValueError('Explicit action required')
    if env['FOODS_INTAKE_ACTION']=='open' and env.get('FOODS_PUBLIC_INTAKE_APPROVED')!='true':raise ValueError('Public opening approval required')
    for key in ['GITHUB_SHA','FOODS_PAUSED_RELEASE_SHA']:
        if not re.fullmatch(r'[0-9a-f]{40}',env.get(key,'')):raise ValueError('Exact release source required')
    if not re.fullmatch(r'\d+',env.get('GITHUB_RUN_ID','')):raise ValueError('Run identity required')

def private_replace(sftp,path,data,expected,tag):
    if release.read(sftp,path)!=expected or stat.S_IMODE(sftp.lstat(path).st_mode)!=0o600:raise ValueError('Private configuration changed')
    temp=path+'.'+tag
    release.write_new(sftp,temp,data,0o600)
    try:
        if release.read(sftp,path)!=expected:raise ValueError('Private configuration changed')
        sftp.posix_rename(temp,path)
    finally:
        if release.read(sftp,temp,True) is not None:sftp.remove(temp)
    if release.read(sftp,path)!=data or stat.S_IMODE(sftp.lstat(path).st_mode)!=0o600:raise ValueError('Private setting readback failed')

def verify_public(active,page):
    if release.http('https://staurusfoods.com/supply.html')!=(200,page):raise ValueError('Public page differs')
    status,raw=release.http('https://staurusfoods.com/api/supplier.php',post=True)
    body=json.loads(raw)
    expected='Please reload the form before submitting.' if active else 'Supplier registration is not open yet. Please contact info@staurusfoods.com.'
    if status!=(400 if active else 503) or body!={'success':False,'message':expected,'reference':None}:raise ValueError('Public intake state not confirmed')

def control(sftp,env):
    identity(env);route.inspect(sftp)
    root=route.HOME+'/public_html';folder=route.HOME+'/private-auth/foods-supplier-live';config_path=folder+'/config.json'
    release.directory(sftp,folder,0o700);release.directory(sftp,folder+'/rate',0o700)
    for p in [root,root+'/api',root+'/assets']:release.directory(sftp,p)
    raw=release.read(sftp,config_path);config=json.loads(raw)
    if stat.S_IMODE(sftp.lstat(config_path).st_mode)!=0o600 or set(config)!={'schema_version','enabled','project_ref','server_key'} or config['schema_version']!=1 or not isinstance(config['enabled'],bool) or config['project_ref']!='fpseihhfrkhpbmpahqgm' or not re.fullmatch(r'sb_secret_[A-Za-z0-9_-]{20,200}',config['server_key']):raise ValueError('Unexpected private configuration')
    paused=release.bundle();active=(release.ROOT/'site/supply.html').read_bytes()
    receipt_path=route.HOME+'/private-auth/foods-supplier-releases/'+env['FOODS_PAUSED_RELEASE_SHA']
    release.directory(sftp,receipt_path,0o700)
    receipt=json.loads(release.read(sftp,receipt_path+'/receipt.json'))
    if receipt['source_commit']!=env['FOODS_PAUSED_RELEASE_SHA'] or receipt['status']!='released-paused' or set(receipt['files'])!=set(release.FILES):raise ValueError('Reviewed release receipt differs')
    for name in release.FILES:
        if receipt['files'][name]['new_sha256']!=release.digest(paused[name]):raise ValueError('Source no longer matches reviewed release')
    opening=env['FOODS_INTAKE_ACTION']=='open'
    audit_path=receipt_path+'/'+env['FOODS_INTAKE_ACTION']+'-'+env['GITHUB_RUN_ID']+'.json'
    if release.read(sftp,audit_path,True) is not None:raise ValueError('Existing action needs reconciliation')
    # Opening requires all five reviewed public files; pausing must still work after asset drift.
    if opening:
        if config['enabled']:raise ValueError('Already open; reconcile before repeating')
        for name in release.FILES:
            if release.read(sftp,root+'/'+name)!=paused[name]:raise ValueError('Public release changed')
    else:
        # The private off switch is written before any page checks or public-file changes.
        pass
    def set_flag(value):
        states={state:(json.dumps(dict(config,enabled=state),sort_keys=True)+'\n').encode() for state in [False,True]}
        current=release.read(sftp,config_path)
        if current not in [raw,*states.values()]:raise ValueError('Private configuration changed independently')
        private_replace(sftp,config_path,states[value],current,env['GITHUB_RUN_ID'])
    try:
        if opening:
            release.replace(sftp,root+'/supply.html',active,paused['supply.html'],env['GITHUB_RUN_ID'])
            set_flag(True)
        else:
            set_flag(False)
            current=release.read(sftp,root+'/supply.html',True)
            if current not in [active,paused['supply.html']]:raise ValueError('Intake paused; changed page needs review')
            if current!=paused['supply.html']:release.replace(sftp,root+'/supply.html',paused['supply.html'],current,env['GITHUB_RUN_ID'])
        verify_public(opening,active if opening else paused['supply.html'])
    except BaseException:
        set_flag(False)
        current=release.read(sftp,root+'/supply.html',True)
        if current==active:release.replace(sftp,root+'/supply.html',paused['supply.html'],active,env['GITHUB_RUN_ID'])
        raise
    result={'source_commit':env['GITHUB_SHA'],'reviewed_release':env['FOODS_PAUSED_RELEASE_SHA'],'run_id':env['GITHUB_RUN_ID'],
        'action':env['FOODS_INTAKE_ACTION'],'intake_enabled':opening,'public_page_verified':True,'invalid_post_rejected':True,
        'valid_applications_submitted_by_check':0,'database_records_modified_by_control':False,'config_mode':'0600','incremental_service_cost_usd':0}
    release.write_new(sftp,audit_path,(json.dumps(result,indent=2)+'\n').encode(),0o600)
    return result

def run(env):
    identity(env)
    print(json.dumps(route.connection.main(lambda sftp:control(sftp,env))))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Foods intake control stopped: '+type(error).__name__)
