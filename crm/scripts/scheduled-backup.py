#!/usr/bin/env python3
"""One daily encrypted backup on existing storage. No paid resources or public artifacts."""
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


hosted = module('foods_hosted_daily', 'hosted-backup.py')
storage = module('foods_daily_storage', 'store-first-backup.py')
ROOT = '/home/staurusfoods.com/private-backups/foods-crm'
DAILY = ROOT + '/daily'
MAX_ARCHIVE = 10 * 1024 * 1024
MAX_TOTAL = 128 * 1024 * 1024


def prepare(sftp):
    if sftp.normalize('.') != '/home/staurusfoods.com':
        raise ValueError('Unexpected Foods hosting account')
    for path in ['/home/staurusfoods.com/private-backups', ROOT]:
        storage.real_directory(sftp, path)
    try:
        sftp.lstat(DAILY)
    except FileNotFoundError:
        sftp.mkdir(DAILY, 0o700)
    storage.real_directory(sftp, DAILY)
    if stat.S_IMODE(sftp.lstat(DAILY).st_mode) != 0o700:
        raise ValueError('Daily backup storage must be private')
    total = 0
    for index, item in enumerate(sftp.listdir_iter(DAILY)):
        if index >= 1000 or not stat.S_ISREG(item.st_mode):
            raise ValueError('Unexpected or excessive daily backup entries')
        total += item.st_size
    return total


def prior_backup(sftp, day):
    marker = DAILY + '/' + day + '.json'
    try:
        attrs = sftp.lstat(marker)
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(attrs.st_mode) or stat.S_IMODE(attrs.st_mode) != 0o600 or attrs.st_size > 16384:
        raise ValueError('Invalid daily receipt')
    with sftp.open(marker, 'rb') as stream:
        receipt = json.loads(stream.read(16385))
    validate_receipt(receipt)
    if not receipt['created_at_utc'].startswith(day.replace('-', '')):
        raise ValueError('Receipt date mismatch')
    archive = DAILY + '/' + receipt['filename']
    attrs = sftp.lstat(archive)
    if not stat.S_ISREG(attrs.st_mode) or stat.S_IMODE(attrs.st_mode) != 0o600 or attrs.st_size != receipt['encrypted_bytes']:
        raise ValueError('Prior daily archive metadata mismatch')
    digest = hashlib.sha256()
    with sftp.open(archive, 'rb') as stream:
        while chunk := stream.read(65536):
            digest.update(chunk)
    if digest.hexdigest() != receipt['sha256']:
        raise ValueError('Prior daily archive checksum mismatch')
    return receipt


def validate_receipt(receipt):
    if (receipt.get('project_ref') != 'fpseihhfrkhpbmpahqgm'
            or receipt.get('recipient_fingerprint') != hosted.RECIPIENT
            or receipt.get('backup_created') is not True
            or not isinstance(receipt.get('encrypted_bytes'), int)
            or not 0 < receipt['encrypted_bytes'] <= MAX_ARCHIVE
            or not re.fullmatch(r'foods-[0-9]{8}T[0-9]{6}Z-[0-9]+\.dump\.gpg', receipt.get('filename', ''))
            or not re.fullmatch(r'[0-9a-f]{64}', receipt.get('sha256', ''))
            or not re.fullmatch(r'[0-9]{8}T[0-9]{6}Z', receipt.get('created_at_utc', ''))):
        raise ValueError('Daily archive binding or size limit failed')


def run(environ):
    if (environ.get('GITHUB_REF') != 'refs/heads/feature/phase-2-buyer-crm'
            or environ.get('FOODS_REPOSITORY_PUBLIC') != 'true'
            or environ.get('GITHUB_REPOSITORY') != 'bienosie/staurus-foods'
            or environ.get('SFTP_HOST') != 'ssh.gb.stackcp.com'
            or environ.get('SFTP_USER') != 'staurusfoods.com'
            or environ.get('SFTP_VERIFIED_RSA_ONLY') != 'true'):
        raise ValueError('Free-only backup target guard failed')
    day = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    def precheck(sftp):
        total = prepare(sftp)
        previous = prior_backup(sftp, day)
        if previous:
            return previous
        if total + MAX_ARCHIVE + 16384 > MAX_TOTAL:
            raise ValueError('Private storage cap reached; review retention before another export')
        return None
    previous = storage.connection.main(precheck)
    if previous:
        return {'already_backed_up_today': True, 'remote_checksum_verified': True, 'restore_verified': False}
    # Export processes receive no SFTP authentication material.
    clean = {k: v for k, v in environ.items() if not k.startswith('SFTP_')}
    receipt = hosted.capture(clean)
    validate_receipt(receipt)
    archive = Path(environ['FOODS_BACKUP_OUTPUT_DIR']) / receipt['filename']
    if archive.is_symlink():
        raise ValueError('Archive must be a regular private file')
    data = archive.read_bytes()
    if len(data) != receipt['encrypted_bytes'] or hashlib.sha256(data).hexdigest() != receipt['sha256']:
        raise ValueError('Local archive checksum mismatch')
    receipt['storage'] = 'existing CloudNext private-backups/foods-crm/daily'
    raw = (json.dumps(receipt, indent=2) + '\n').encode()
    def upload(sftp):
        total = prepare(sftp)
        if total + len(data) + len(raw) > MAX_TOTAL:
            raise ValueError('Private storage cap reached; no upload or upgrade performed')
        storage.publish(sftp, DAILY + '/' + receipt['filename'], data)
        storage.publish(sftp, DAILY + '/' + day + '.json', raw)
    storage.connection.main(upload)
    return {'backup_created': True, 'remote_checksum_verified': True,
            'encrypted_bytes': len(data), 'sha256': receipt['sha256'],
            'storage_cap_bytes': MAX_TOTAL, 'incremental_service_cost_usd': 0,
            'restore_verified': False}


if __name__ == '__main__':
    try:
        print(json.dumps(run(os.environ)))
    except Exception as error:
        print('Daily encrypted backup did not complete: ' + type(error).__name__, file=sys.stderr)
        sys.exit(1)
