"""Remove only the checksum-matched temporary download after the owner's restore PASS."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat

spec=importlib.util.spec_from_file_location('download',Path(__file__).with_name('prepare-recovery-download.py'))
download=importlib.util.module_from_spec(spec);spec.loader.exec_module(download)
FOLDER=download.route.HOME+'/preview-site/recovery-download-48508664411'
ORDER=['backup.php','index.html','Test-Foods-Recovery.ps1','checksums.txt','.htaccess']

def remove_verified_files(sftp,folder,expected):
    try:attrs=sftp.lstat(folder)
    except FileNotFoundError:return False
    if not stat.S_ISDIR(attrs.st_mode) or sftp.normalize(folder)!=folder:raise ValueError('Unexpected download directory')
    names=set(sftp.listdir(folder))
    if names-set(ORDER):raise ValueError('Unexpected files; no deletion performed')
    # Validate every remaining file before the first deletion, including partial-cleanup retries.
    for name in names:
        path=folder+'/'+name;attrs=sftp.lstat(path)
        if not stat.S_ISREG(attrs.st_mode) or attrs.st_size>65536:raise ValueError('Unexpected download file')
        with sftp.open(path,'rb') as f:
            if hashlib.sha256(f.read(65537)).hexdigest()!=expected[name]:raise ValueError('Download changed; no deletion performed')
    # Disable download first and keep authentication in place until all other files are gone.
    for name in ORDER:
        if name in names:sftp.remove(folder+'/'+name)
    sftp.rmdir(folder)
    try:sftp.lstat(folder)
    except FileNotFoundError:return True
    raise ValueError('Download directory still exists')

def run(env):
    required={'GITHUB_REPOSITORY':'bienosie/staurus-foods','GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm',
        'FOODS_REPOSITORY_PUBLIC':'true','SFTP_HOST':'ssh.gb.stackcp.com','SFTP_USER':'staurusfoods.com',
        'SFTP_VERIFIED_RSA_ONLY':'true','FOODS_OWNER_RESTORE_CONFIRMED':'true'}
    if any(env.get(k)!=v for k,v in required.items()):raise ValueError('Owner-confirmed Foods cleanup guard failed')
    def operation(sftp):
        download.route.inspect(sftp)
        download.daily.storage.real_directory(sftp,download.daily.DAILY)
        candidates=[]
        for index,item in enumerate(sftp.listdir_iter(download.daily.DAILY)):
            if index>=1000:raise ValueError('Unexpected backup directory size')
            if re.fullmatch(r'foods-[0-9]{8}T[0-9]{6}Z-'+download.BACKUP_RUN+r'\.dump\.gpg\.json',item.filename):
                if not stat.S_ISREG(item.st_mode) or item.st_size>16384:raise ValueError('Unsafe backup receipt')
                candidates.append(item.filename)
        if len(candidates)!=1:raise ValueError('Pinned archive receipt not unique')
        with sftp.open(download.daily.DAILY+'/'+candidates[0],'rb') as f:receipt=json.loads(f.read(16385))
        download.daily.validate_receipt(receipt)
        if receipt['sha256']!=download.BACKUP_SHA or receipt['encrypted_bytes']!=download.BACKUP_BYTES:raise ValueError('Pinned archive differs')
        archive=download.daily.DAILY+'/'+receipt['filename']
        def verify_archive():
            attrs=sftp.lstat(archive)
            if not stat.S_ISREG(attrs.st_mode) or attrs.st_size!=download.BACKUP_BYTES or stat.S_IMODE(attrs.st_mode)!=0o600:raise ValueError('Unsafe archive')
            with sftp.open(archive,'rb') as f:
                if hashlib.sha256(f.read(download.BACKUP_BYTES+1)).hexdigest()!=download.BACKUP_SHA:raise ValueError('Archive checksum mismatch')
        verify_archive()
        access=('Options -Indexes\nAuthType Basic\nAuthName "Staurus Foods private recovery"\nAuthUserFile '+download.route.APACHE+'/private-auth/.htpasswd.txt\nRequire valid-user\nHeader always set Cache-Control "no-store"\nHeader always set X-Robots-Tag "noindex, nofollow, noarchive"\n').encode()
        checksums=(download.BACKUP_SHA+'  Staurus-Foods-Backup-2026-12-10.dump.gpg\n'+download.SCRIPT_SHA+'  Test-Foods-Recovery.ps1\n').encode()
        php=download.download_php(download.route.APACHE+archive[len(download.route.HOME):],1796979149)
        expected={'.htaccess':hashlib.sha256(access).hexdigest(),'checksums.txt':hashlib.sha256(checksums).hexdigest(),
            'backup.php':hashlib.sha256(php).hexdigest(),'Test-Foods-Recovery.ps1':download.SCRIPT_SHA,
            'index.html':'a10f3cfe684336028979c8dbfc7349ceb1870936d4ff37409dc84dcd2510921f'}
        removed=remove_verified_files(sftp,FOLDER,expected)
        verify_archive()
        return {'temporary_download_removed':True,'already_absent':not removed,'original_archive_checksum_verified_after_cleanup':True,
            'encrypted_archive_retained':True,'owner_reported_restore_pass':True,'local_report_independently_read':False,
            'managed_service_recovery_verified':False,'incremental_service_cost_usd':0}
    print(json.dumps(download.route.connection.main(operation)))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Recovery download cleanup stopped: '+type(error).__name__)
