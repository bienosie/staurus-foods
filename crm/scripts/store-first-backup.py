#!/usr/bin/env python3
"""Store only the checksum-confirmed commissioning ciphertext outside web roots."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import stat
import sys
import uuid

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('foods_sftp', ROOT / 'scripts/sftp_preflight.py')
connection = importlib.util.module_from_spec(spec)
spec.loader.exec_module(connection)
NAME = 'foods-20261209T005246Z-48199896468.dump.gpg'
SHA = 'de68ce9c4559127762ea3ae922d4accc7df6814006a3ea6fd3bcafc953142ddd'
SIZE = 433620
RECIPIENT = '41672C047BD7DA3671AFFEEECDB141BA8F4E306E'


def validate_local(directory):
    directory = Path(directory)
    archive = directory / NAME
    receipt_path = directory / (NAME + '.json')
    if archive.is_symlink() or receipt_path.is_symlink():
        raise ValueError('Local backup inputs must not be symlinks')
    data = archive.read_bytes()
    receipt = json.loads(receipt_path.read_text())
    if len(data) != SIZE or hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError('Commissioning ciphertext checksum does not match')
    expected = {'filename': NAME, 'sha256': SHA, 'encrypted_bytes': SIZE,
                'project_ref': 'fpseihhfrkhpbmpahqgm', 'recipient_fingerprint': RECIPIENT,
                'run_id': '48199896468', 'backup_created': True, 'restore_verified': False}
    if any(receipt.get(key) != value for key, value in expected.items()):
        raise ValueError('Commissioning receipt does not match')
    return data, (json.dumps(receipt, indent=2) + '\n').encode()


def real_directory(sftp, path):
    if not stat.S_ISDIR(sftp.lstat(path).st_mode) or sftp.normalize(path) != path:
        raise ValueError('Storage directory must be real and canonical')


def verify_file(sftp, path, expected):
    attrs = sftp.lstat(path)
    if not stat.S_ISREG(attrs.st_mode) or stat.S_IMODE(attrs.st_mode) != 0o600 or attrs.st_size != len(expected):
        raise ValueError('Remote file permissions or size do not match')
    digest = hashlib.sha256()
    with sftp.open(path, 'rb') as stream:
        while chunk := stream.read(65536):
            digest.update(chunk)
    if digest.digest() != hashlib.sha256(expected).digest():
        raise ValueError('Remote readback checksum does not match')


def publish(sftp, target, data):
    try:
        sftp.lstat(target)
    except FileNotFoundError:
        pass
    else:
        verify_file(sftp, target, data)
        return 'existing-verified'
    temporary = target + '.' + uuid.uuid4().hex + '.partial'
    created = False
    try:
        with sftp.open(temporary, 'wx') as stream:
            created = True
            sftp.chmod(temporary, 0o600)
            stream.write(data)
            stream.flush()
        verify_file(sftp, temporary, data)
        # Standard SFTP rename fails if destination exists. Never use posix_rename.
        sftp.rename(temporary, target)
        created = False
        verify_file(sftp, target, data)
        return 'uploaded-verified'
    finally:
        if created:
            sftp.remove(temporary)


def store(sftp, archive, receipt):
    home = sftp.normalize('.')
    if home != '/home/staurusfoods.com':
        raise ValueError('Unexpected Foods SFTP home')
    parent = home + '/private-backups'
    real_directory(sftp, parent)
    target_dir = parent + '/foods-crm'
    try:
        sftp.lstat(target_dir)
    except FileNotFoundError:
        sftp.mkdir(target_dir, 0o700)
    real_directory(sftp, target_dir)
    if stat.S_IMODE(sftp.lstat(target_dir).st_mode) != 0o700:
        raise ValueError('Backup subdirectory must have private permissions')
    archive_state = publish(sftp, target_dir + '/' + NAME, archive)
    receipt_state = publish(sftp, target_dir + '/' + NAME + '.json', receipt)
    return {'hosting_copy_verified': True, 'sha256': SHA, 'encrypted_bytes': SIZE,
            'directory': 'private-backups/foods-crm', 'archive': archive_state,
            'receipt': receipt_state, 'file_mode': '0600', 'directory_mode': '0700',
            'restore_verified': False}


def main():
    if (os.environ.get('GITHUB_REF') != 'refs/heads/feature/phase-2-buyer-crm'
            or os.environ.get('SFTP_HOST') != 'ssh.gb.stackcp.com'
            or os.environ.get('SFTP_USER') != 'staurusfoods.com'
            or os.environ.get('SFTP_VERIFIED_RSA_ONLY') != 'true'):
        raise ValueError('Commissioning target or verified host policy does not match')
    archive, receipt = validate_local(os.environ['FOODS_EXISTING_BACKUP_DIR'])
    print(json.dumps(connection.main(lambda sftp: store(sftp, archive, receipt))))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('Encrypted backup storage did not complete: ' + type(error).__name__, file=sys.stderr)
        sys.exit(1)
