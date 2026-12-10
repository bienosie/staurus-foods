"""Upload one immutable, protected Foods CRM preview. Never deploys production."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import stat
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
import deploy as hosting

spec = importlib.util.spec_from_file_location('http_check', Path(__file__).with_name('verify-staging-http.py'))
http_check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(http_check)

PREVIEW = '/home/sites/10b/f/ffe8ba666a/preview-site'
PRODUCTION = '/home/sites/10b/f/ffe8ba666a/public_html'
AUTH_FILE = '/home/sites/10b/f/ffe8ba666a/private-auth/.htpasswd.txt'


def deploy(sftp, bundle):
    manifest = http_check.read_bundle(bundle)
    print('CRM deployment: local bundle validated.', flush=True)
    if set(manifest['files']) != http_check.FILES | http_check.RECOVERY_FILES | http_check.SUPPLIER_FILES | http_check.APPLICATION_FILES | http_check.REQUIREMENT_FILES | http_check.BUYER_APPLICATION_FILES | http_check.TASK_FILES:
        raise ValueError('Expected the complete recovery-enabled CRM bundle')
    if hosting.root(sftp, 'PREVIEW_DIR') != PREVIEW or hosting.root(sftp, 'PRODUCTION_DIR') != PRODUCTION:
        raise ValueError('Hosting roots do not match the commissioned Foods account')
    hosting.disjoint(PREVIEW, PRODUCTION, str(Path(AUTH_FILE).parent))
    if hosting.required('PREVIEW_PROTECTION_VERIFIED') != 'true':
        raise ValueError('Preview protection must be verified')
    if not stat.S_ISREG(sftp.lstat(AUTH_FILE).st_mode):
        raise ValueError('Expected the existing private authentication file')
    print('CRM deployment: Foods roots and private authentication file verified.', flush=True)
    access = (bundle / '.htaccess').read_text()
    if f'AuthUserFile {AUTH_FILE}\n' not in access or 'Require valid-user\n' not in access:
        raise ValueError('Unexpected CRM authentication configuration')
    sha = manifest['source_sha']
    destination = PREVIEW + '/crm-' + sha
    if hosting.exists(sftp, destination):
        if not stat.S_ISDIR(sftp.lstat(destination).st_mode):
            raise ValueError('Release is not a real directory')
        if json.loads(hosting.read(sftp, destination + '/release.json')) != manifest:
            raise ValueError('Existing immutable release differs')
        hosting.verify(sftp, destination, manifest['files'])
        return
    temporary = PREVIEW + '/.crm-upload-' + sha
    if hosting.exists(sftp, temporary):
        raise ValueError('Inspect the incomplete prior upload before retrying')
    sftp.mkdir(temporary)
    # Protection is uploaded before any application file, inside the protected parent.
    names = ['.htaccess'] + sorted(set(manifest['files']) - {'.htaccess'}) + ['release.json']
    for name in names:
        hosting.write(sftp, temporary + '/' + name, (bundle / name).read_bytes())
    hosting.verify(sftp, temporary, manifest['files'])
    sftp.rename(temporary, destination)
    hosting.verify(sftp, destination, manifest['files'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bundle', required=True, type=Path)
    args = parser.parse_args()
    import paramiko
    with tempfile.TemporaryDirectory() as temporary:
        known = Path(temporary) / 'known_hosts'
        known.write_text(hosting.required('SFTP_KNOWN_HOSTS') + '\n')
        client = paramiko.SSHClient()
        client.load_host_keys(str(known))
        client.set_missing_host_key_policy(paramiko.RejectPolicy())
        options = dict(hostname=hosting.required('SFTP_HOST'), port=int(os.getenv('SFTP_PORT', '22')),
                       username=hosting.required('SFTP_USER'), allow_agent=False, look_for_keys=False,
                       timeout=30, auth_timeout=30, banner_timeout=30)
        if os.getenv('SFTP_PRIVATE_KEY'):
            key = Path(temporary) / 'key'
            key.write_text(os.environ['SFTP_PRIVATE_KEY'] + '\n')
            key.chmod(0o600)
            options['key_filename'] = str(key)
        else:
            options['password'] = hosting.required('SFTP_PASSWORD')
        try:
            print('CRM deployment: connecting with the configured pinned host key.', flush=True)
            client.connect(**options)
            print('CRM deployment: SFTP authentication succeeded.', flush=True)
            with client.open_sftp() as sftp:
                deploy(sftp, args.bundle)
        finally:
            client.close()
    print('Immutable Foods CRM preview uploaded and checksum-verified.')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Class names identify the failing layer without exposing credentials or remote responses.
        raise SystemExit('CRM preview deployment failed (' + type(error).__name__ + '). Check the last completed stage and protected host configuration.')
