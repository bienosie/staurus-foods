#!/usr/bin/env python3
"""Fresh owner-key export before the single supplier migration, under the existing storage cap."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
spec=importlib.util.spec_from_file_location('daily',Path(__file__).with_name('scheduled-backup.py'))
daily=importlib.util.module_from_spec(spec);spec.loader.exec_module(daily)

def run(env):
    if (env.get('GITHUB_REPOSITORY')!='bienosie/staurus-foods' or env.get('GITHUB_REF')!='refs/heads/feature/phase-2-buyer-crm'
        or env.get('FOODS_REPOSITORY_PUBLIC')!='true' or env.get('SFTP_HOST')!='ssh.gb.stackcp.com'
        or env.get('SFTP_USER')!='staurusfoods.com' or env.get('SFTP_VERIFIED_RSA_ONLY')!='true'):
        raise ValueError('Foods target guard failed')
    def room(sftp):
        if daily.prepare(sftp)+daily.MAX_ARCHIVE+16384>daily.MAX_TOTAL:
            raise ValueError('Backup cap reached')
    daily.storage.connection.main(room)
    receipt=daily.hosted.capture({k:v for k,v in env.items() if not k.startswith('SFTP_')})
    daily.validate_receipt(receipt)
    archive=Path(env['FOODS_BACKUP_OUTPUT_DIR'])/receipt['filename']
    if archive.is_symlink() or archive.stat().st_mode & 0o077: raise ValueError('Unsafe archive')
    data=archive.read_bytes()
    if len(data)!=receipt['encrypted_bytes'] or hashlib.sha256(data).hexdigest()!=receipt['sha256']:
        raise ValueError('Ciphertext mismatch')
    receipt.update(storage='existing CloudNext private-backups/foods-crm/daily',purpose='before-supplier-migration')
    raw=(json.dumps(receipt,indent=2)+'\n').encode()
    def upload(sftp):
        room(sftp)
        daily.storage.publish(sftp,daily.DAILY+'/'+receipt['filename'],data)
        daily.storage.publish(sftp,daily.DAILY+'/'+receipt['filename']+'.json',raw)
    daily.storage.connection.main(upload)
    receipt['remote_checksum_verified']=True
    path=Path(env['FOODS_BACKUP_OUTPUT_DIR'])/'migration-backup-receipt.json'
    with open(path,'x',opener=lambda p,f:os.open(p,f,0o600)) as f:json.dump(receipt,f)
    return {'fresh_pre_migration_backup':True,'remote_checksum_verified':True,'sha256':receipt['sha256'],'encrypted_bytes':len(data),'incremental_service_cost_usd':0,'restore_verified':False}
if __name__=='__main__':
    try:print(json.dumps(run(os.environ)))
    except Exception as error:raise SystemExit('Pre-migration backup failed: '+type(error).__name__)
