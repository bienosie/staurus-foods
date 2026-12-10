"""Use the confirmed Foods SFTP home while preserving Apache's absolute auth path."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import stat
import sys
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
import sftp_preflight as connection
spec=importlib.util.spec_from_file_location('preview',Path(__file__).with_name('deploy-staging.py'))
preview=importlib.util.module_from_spec(spec);spec.loader.exec_module(preview)
HOME='/home/staurusfoods.com'
APACHE='/home/sites/10b/f/ffe8ba666a'
KNOWN='cecd08a94c7b9d107834bbe701e863ad2e1c2ec6'

class MappedSFTP:
    def __init__(self,sftp):self.sftp=sftp
    def path(self,path,write=False):
        if '..' in path.split('/') or not any(path==APACHE+'/'+p or path.startswith(APACHE+'/'+p+'/') for p in ['preview-site','public_html','private-auth']):raise ValueError('Unexpected route')
        if write and not path.startswith(preview.PREVIEW+'/.crm-upload-') and not path.startswith(preview.PREVIEW+'/crm-'):raise ValueError('Only immutable CRM previews may be written')
        return HOME+path[len(APACHE):]
    def lstat(self,path):return self.sftp.lstat(self.path(path))
    def normalize(self,path):
        mapped=self.path(path)
        if self.sftp.normalize(mapped)!=mapped:raise ValueError('Non-canonical path')
        return path
    def open(self,path,mode):return self.sftp.open(self.path(path,write=any(c in mode for c in 'wax+')),mode)
    def mkdir(self,path):return self.sftp.mkdir(self.path(path,write=True))
    def rename(self,a,b):return self.sftp.rename(self.path(a,write=True),self.path(b,write=True))

def inspect(sftp):
    if sftp.normalize('.')!=HOME:raise ValueError('Unexpected account home')
    mapped=MappedSFTP(sftp)
    for p in [preview.PREVIEW,preview.PRODUCTION,APACHE+'/private-auth']:
        if not stat.S_ISDIR(mapped.lstat(p).st_mode):raise ValueError('Expected real directories')
        mapped.normalize(p)
    if not stat.S_ISREG(mapped.lstat(preview.AUTH_FILE).st_mode):raise ValueError('Private auth file missing')
    prior=preview.PREVIEW+'/crm-'+KNOWN
    manifest=json.loads(preview.hosting.read(mapped,prior+'/release.json'))
    if manifest.get('source_sha')!=KNOWN or set(manifest['files'])!=preview.http_check.FILES|preview.http_check.RECOVERY_FILES:raise ValueError('Known preview differs')
    preview.hosting.verify(mapped,prior,manifest['files'])
    return mapped

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--inspect',action='store_true');parser.add_argument('--bundle',type=Path);args=parser.parse_args()
    if (os.environ.get('GITHUB_REPOSITORY')!='bienosie/staurus-foods' or os.environ.get('GITHUB_REF')!='refs/heads/feature/phase-2-buyer-crm'
        or os.environ.get('SFTP_HOST')!='ssh.gb.stackcp.com' or os.environ.get('SFTP_USER')!='staurusfoods.com' or os.environ.get('SFTP_VERIFIED_RSA_ONLY')!='true'):raise ValueError('Foods deployment guard failed')
    def operation(sftp):
        mapped=inspect(sftp)
        if not args.inspect:
            if not args.bundle:raise ValueError('Bundle required')
            preview.deploy(mapped,args.bundle)
        return {'confirmed_foods_sftp_route':True,'known_preview_checksums':True,'new_preview_uploaded':not args.inspect}
    print(json.dumps(connection.main(operation)))
if __name__=='__main__':
    try:main()
    except Exception as error:raise SystemExit('Foods preview routing failed: '+type(error).__name__)
