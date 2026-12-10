"""Prepare disabled persistent Foods configuration outside both document roots."""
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
        'SFTP_VERIFIED_RSA_ONLY':'true','FOODS_PRIVATE_CONFIG_PREPARE':'true'}
    if any(env.get(k)!=v for k,v in expected.items()):raise ValueError('Foods private preparation guard failed')
    if not re.fullmatch(r'[0-9a-f]{40}',env.get('GITHUB_SHA','')):raise ValueError('Source identity required')

def prepare(sftp,env):
    identity(env)
    key=env.get('FOODS_SUPPLIER_SERVER_KEY','')
    if not re.fullmatch(r'sb_secret_[A-Za-z0-9_-]{20,200}',key):raise ValueError('Existing modern Foods key required')
    route.inspect(sftp)
    folder=route.HOME+'/private-auth/foods-supplier-live'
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
    return {'project_ref':PROJECT,'source_commit':env['GITHUB_SHA'],'private_configuration_prepared':True,
        'already_prepared':exists,'intake_enabled':False,'config_mode':'0600','directory_mode':'0700',
        'outside_public_roots':True,'public_files_modified':False,'database_accessed':False,'incremental_service_cost_usd':0}

def run(env):
    identity(env)
    print(json.dumps(route.connection.main(lambda sftp:prepare(sftp,env))))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Private Foods preparation stopped: '+type(error).__name__)
