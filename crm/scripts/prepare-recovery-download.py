"""Expose one existing ciphertext through an expiring, authenticated preview download."""
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import time
import urllib.request
import urllib.error

HERE=Path(__file__).resolve().parent
def module(name,filename):
    spec=importlib.util.spec_from_file_location(name,HERE/filename)
    result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result
route=module('download_route','foods-preview-route.py')
daily=module('download_daily','scheduled-backup.py')
ROOT=HERE.parents[1]
BACKUP_RUN='48505637508'
BACKUP_SHA='401a757a9df424353ff9ba8c226e5802a66b99cbc1bdbd0c08331196b6a7787f'
BACKUP_BYTES=527122
SCRIPT_SHA='11247a2a30c127afd935daab2c514ec4d6605bbdd03e10f6e0efc5d2ddd228a5'
FILES=['index.html','backup.php','Test-Foods-Recovery.ps1','checksums.txt','.htaccess']

def download_php(path,expires):
    if not re.fullmatch(r'/home/sites/10b/f/ffe8ba666a/private-backups/foods-crm/daily/foods-[0-9]{8}T[0-9]{6}Z-'+BACKUP_RUN+r'\.dump\.gpg',path):
        raise ValueError('Unexpected archive path')
    return ('''<?php
declare(strict_types=1);
header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
if (time()>EXPIRES) {http_response_code(410);exit('This recovery download has expired.');}
if (($_SERVER['REQUEST_METHOD']??'')!=='GET') {http_response_code(405);exit;}
$path='ARCHIVE';
if (is_link($path) || !is_file($path) || filesize($path)!==BYTES || hash_file('sha256',$path)!=='SHA') {http_response_code(503);exit('Archive verification failed.');}
header('Content-Type: application/octet-stream');
header('Content-Disposition: attachment; filename="Staurus-Foods-Backup-2026-12-10.dump.gpg"');
header('Content-Length: BYTES');readfile($path);
'''.replace('EXPIRES',str(expires)).replace('ARCHIVE',path).replace('BYTES',str(BACKUP_BYTES)).replace('SHA',BACKUP_SHA)).encode()

def run(env):
    if (env.get('GITHUB_REPOSITORY')!='bienosie/staurus-foods' or env.get('GITHUB_REF')!='refs/heads/feature/phase-2-buyer-crm'
        or env.get('FOODS_REPOSITORY_PUBLIC')!='true' or env.get('SFTP_HOST')!='ssh.gb.stackcp.com'
        or env.get('SFTP_USER')!='staurusfoods.com' or env.get('SFTP_VERIFIED_RSA_ONLY')!='true'):
        raise ValueError('Foods recovery download guard failed')
    run_id=env.get('GITHUB_RUN_ID','')
    if not re.fullmatch(r'\d+',run_id):raise ValueError('Invalid run')
    username=env.get('PREVIEW_HTTP_USER','staurus-preview');password=env.get('PREVIEW_HTTP_PASSWORD','')
    if not password:raise ValueError('Existing preview authentication required')
    script=(ROOT/'crm/recovery-test/Test-Foods-Recovery.ps1').read_bytes()
    if hashlib.sha256(script).hexdigest()!=SCRIPT_SHA:raise ValueError('Recovery script changed')
    name='recovery-download-'+run_id
    folder=route.HOME+'/preview-site/'+name
    url='https://preview.staurusfoods.com/'+name+'/'
    expires=int(time.time())+86400
    auth=base64.b64encode((username+':'+password).encode()).decode()
    def fetch(path,authenticated=True):
        headers={'Cache-Control':'no-cache'}
        if authenticated:headers['Authorization']='Basic '+auth
        # Do not send existing preview credentials to a redirected destination.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs):return None
        try:
            with urllib.request.build_opener(NoRedirect).open(urllib.request.Request(url+path,headers=headers),timeout=30) as response:
                return response.status,response.read(BACKUP_BYTES+20000)
        except urllib.error.HTTPError as error:return error.code,b''
    def operation(sftp):
        route.inspect(sftp)
        daily.prepare(sftp)
        candidates=[]
        for item in sftp.listdir_iter(daily.DAILY):
            if re.fullmatch(r'foods-[0-9]{8}T[0-9]{6}Z-'+BACKUP_RUN+r'\.dump\.gpg\.json',item.filename):
                if not stat.S_ISREG(item.st_mode) or item.st_size>16384:raise ValueError('Unsafe receipt')
                candidates.append(item.filename)
        if len(candidates)!=1:raise ValueError('Expected one pinned backup receipt')
        with sftp.open(daily.DAILY+'/'+candidates[0],'rb') as f:receipt=json.loads(f.read(16385))
        daily.validate_receipt(receipt)
        if receipt['sha256']!=BACKUP_SHA or receipt['encrypted_bytes']!=BACKUP_BYTES:raise ValueError('Pinned backup differs')
        archive=daily.DAILY+'/'+receipt['filename']
        attrs=sftp.lstat(archive)
        if not stat.S_ISREG(attrs.st_mode) or stat.S_IMODE(attrs.st_mode)!=0o600 or attrs.st_size!=BACKUP_BYTES:raise ValueError('Unsafe archive')
        with sftp.open(archive,'rb') as f:
            if hashlib.sha256(f.read(BACKUP_BYTES+1)).hexdigest()!=BACKUP_SHA:raise ValueError('Archive checksum mismatch')
        try:sftp.lstat(folder)
        except FileNotFoundError:pass
        else:raise ValueError('Download directory exists; inspect before retrying')
        sftp.mkdir(folder,0o755)
        try:
            def put(filename,data):
                with sftp.open(folder+'/'+filename,'wx') as f:
                    sftp.chmod(folder+'/'+filename,0o644);f.write(data)
            put('.htaccess',('Options -Indexes\nAuthType Basic\nAuthName "Staurus Foods private recovery"\nAuthUserFile '+route.APACHE+'/private-auth/.htpasswd.txt\nRequire valid-user\nHeader always set Cache-Control "no-store"\nHeader always set X-Robots-Tag "noindex, nofollow, noarchive"\n').encode())
            html='''<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Staurus Foods recovery check</title><main><h1>Staurus Foods recovery check</h1><p>Private recovery download. The encrypted archive expires after 24 hours.</p><ol><li><a href="backup.php">Download encrypted backup, 10 December 2026</a>.</li><li><a href="Test-Foods-Recovery.ps1" download>Download the tested Windows recovery script</a>.</li><li><a href="checksums.txt">Check SHA-256 checksums</a> before decrypting.</li><li>Decrypt the archive locally with Kleopatra. Keep your secret key and passphrase on your PC.</li><li>Run the recovery script with the decrypted .dump path. Share only the PASS summary or failure stage.</li></ol><p>This verifies the selected archive, not a replacement Supabase Auth or Storage service. The original private backup is unchanged.</p></main></html>'''
            put('index.html',html.encode());put('Test-Foods-Recovery.ps1',script)
            put('checksums.txt',(BACKUP_SHA+'  Staurus-Foods-Backup-2026-12-10.dump.gpg\n'+SCRIPT_SHA+'  Test-Foods-Recovery.ps1\n').encode())
            assert fetch('index.html',False)[0]==401
            assert fetch('index.html')==(200,html.encode())
            put('backup.php',download_php(route.APACHE+archive[len(route.HOME):],expires))
            assert fetch('backup.php',False)[0]==401
            status,ciphertext=fetch('backup.php')
            assert status==200 and len(ciphertext)==BACKUP_BYTES and hashlib.sha256(ciphertext).hexdigest()==BACKUP_SHA
            assert fetch('Test-Foods-Recovery.ps1')==(200,script)
        except BaseException:
            for filename in FILES:
                try:
                    if not stat.S_ISREG(sftp.lstat(folder+'/'+filename).st_mode):raise ValueError('Unexpected temporary file')
                    sftp.remove(folder+'/'+filename)
                except FileNotFoundError:pass
            sftp.rmdir(folder)
            raise
        return {'url':url,'expires_unix':expires,'backup_run':BACKUP_RUN,'sha256':BACKUP_SHA,'encrypted_bytes':BACKUP_BYTES,
            'anonymous_denied':True,'authenticated_download_checksum_verified':True,'original_archive_unchanged':True,
            'plaintext_or_private_key_uploaded':False,'restore_verified':False,'incremental_service_cost_usd':0,
            'cleanup_after_owner_download':folder}
    print(json.dumps(route.connection.main(operation)))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Foods recovery download failed: '+type(error).__name__)
