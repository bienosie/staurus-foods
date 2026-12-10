"""Prepare disabled persistent Foods buyer configuration outside both document roots."""
import importlib.util
import json
import os
from pathlib import Path
import re
import stat

spec=importlib.util.spec_from_file_location('route',Path(__file__).with_name('foods-preview-route.py'))
route=importlib.util.module_from_spec(spec);spec.loader.exec_module(route)
PROJECT='fpseihhfrkhpbmpahqgm'

def identity(env):
    expected={'GITHUB_REPOSITORY':'bienosie/staurus-foods','GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm',
        'FOODS_REPOSITORY_PUBLIC':'true','SFTP_HOST':'ssh.gb.stackcp.com','SFTP_USER':'staurusfoods.com',
        'SFTP_VERIFIED_RSA_ONLY':'true','FOODS_BUYER_PRIVATE_CONFIG_PREPARE':'true'}
    if any(env.get(k)!=v for k,v in expected.items()):raise ValueError('Foods private preparation guard failed')
    if not re.fullmatch(r'[0-9a-f]{40}',env.get('GITHUB_SHA','')):raise ValueError('Source identity required')

def supplier_snapshot(sftp):
    folder=route.HOME+'/private-auth/foods-supplier-live'
    for path in [folder,folder+'/rate']:
        a=sftp.lstat(path)
        if not stat.S_ISDIR(a.st_mode) or stat.S_IMODE(a.st_mode)!=0o700 or sftp.normalize(path)!=path:raise ValueError('Unsafe existing supplier directory')
    path=folder+'/config.json';a=sftp.lstat(path)
    if not stat.S_ISREG(a.st_mode) or stat.S_IMODE(a.st_mode)!=0o600 or a.st_size>4096:raise ValueError('Unsafe existing supplier configuration')
    with sftp.open(path,'rb') as f:raw=f.read(4097)
    if len(raw)>4096:raise ValueError('Existing configuration oversized')
    data=json.loads(raw)
    if not isinstance(data,dict) or set(data)!={'schema_version','enabled','project_ref','server_key'} or type(data['schema_version']) is not int or data['schema_version']!=1 or type(data['enabled']) is not bool or data['project_ref']!=PROJECT or not isinstance(data['server_key'],str) or not re.fullmatch(r'sb_secret_[A-Za-z0-9_-]{20,200}',data['server_key']):raise ValueError('Unexpected existing supplier configuration')
    return raw,data

def prepare(sftp,env):
    identity(env)
    route.inspect(sftp)
    supplier_before,source=supplier_snapshot(sftp)
    key=source['server_key']
    folder=route.HOME+'/private-auth/foods-buyer-live'
    rate=folder+'/rate';target=folder+'/config.json'
    payload=(json.dumps(dict(schema_version=1,enabled=False,project_ref=PROJECT,server_key=key),sort_keys=True)+'\n').encode()
    def directory(path):
        attrs=sftp.lstat(path)
        if not stat.S_ISDIR(attrs.st_mode) or stat.S_IMODE(attrs.st_mode)!=0o700 or sftp.normalize(path)!=path:raise ValueError('Unsafe private directory')
    def verify():
        directory(folder);directory(rate)
        if set(sftp.listdir(folder))!={'config.json','rate'} or sftp.listdir(rate):raise ValueError('Existing configuration needs review')
        attrs=sftp.lstat(target)
        if not stat.S_ISREG(attrs.st_mode) or stat.S_IMODE(attrs.st_mode)!=0o600 or attrs.st_size!=len(payload):raise ValueError('Unsafe private configuration')
        with sftp.open(target,'rb') as f:
            if f.read(4097)!=payload:raise ValueError('Existing configuration differs; no overwrite')
    try:sftp.lstat(folder)
    except FileNotFoundError:exists=False
    else:exists=True
    if exists:verify()
    else:
        made=[]
        try:
            sftp.mkdir(folder,0o700);made.append(folder);sftp.chmod(folder,0o700)
            directory(folder)
            sftp.mkdir(rate,0o700);made.append(rate);sftp.chmod(rate,0o700)
            # The new directory is private before the secret file is created.
            with sftp.open(target,'wx') as f:
                made.append(target);sftp.chmod(target,0o600);f.write(payload)
            verify()
        except BaseException:
            # Remove only paths this invocation created; never delete an existing configuration.
            for path in reversed(made):
                attrs=sftp.lstat(path)
                if path==target and stat.S_ISREG(attrs.st_mode):sftp.remove(path)
                elif stat.S_ISDIR(attrs.st_mode):sftp.rmdir(path)
                else:raise ValueError('Unexpected preparation cleanup target')
            raise
    if supplier_snapshot(sftp)[0]!=supplier_before:raise ValueError('Supplier configuration changed during preparation')
    return {'supplier_configuration_unchanged':True,'supplier_intake_enabled':source['enabled'],'project_ref':PROJECT,'source_commit':env['GITHUB_SHA'],'private_configuration_prepared':True,
        'already_prepared':exists,'intake_enabled':False,'config_mode':'0600','directory_mode':'0700',
        'outside_public_roots':True,'public_files_modified':False,'database_accessed':False,'incremental_service_cost_usd':0}

def run(env):
    identity(env)
    print(json.dumps(route.connection.main(lambda sftp:prepare(sftp,env))))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Private buyer preparation stopped: '+type(error).__name__)
