"""Prepare a harmless protected page for normal-browser access before any API key upload."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import stat
import urllib.request
import urllib.error

spec=importlib.util.spec_from_file_location('receipt',Path(__file__).with_name('supplier-hosted-receipt.py'))
receipt=importlib.util.module_from_spec(spec);spec.loader.exec_module(receipt)
GUARD=b'Foods private browser walkthrough ready. No application has been submitted.'

def access_file():
    return ('Options -Indexes\nAuthType Basic\nAuthName "Staurus Foods private walkthrough"\nAuthUserFile '+receipt.route.APACHE+'/private-auth/.htpasswd.txt\nRequire valid-user\nHeader always set Cache-Control "no-store"\nHeader always set X-Robots-Tag "noindex, nofollow, noarchive"\n<Files "handler.php">\nRequire all denied\n</Files>\n').encode()

def run(env):
    name=receipt.identity(env)
    folder=receipt.route.HOME+'/public_html/'+name
    url='https://staurusfoods.com/'+name+'/guard.txt'
    def operation(sftp):
        receipt.route.inspect(sftp)
        try:sftp.lstat(folder)
        except FileNotFoundError:pass
        else:raise ValueError('Existing walkthrough must be reconciled first')
        sftp.mkdir(folder,0o755)
        try:
            for filename,data in [('.htaccess',access_file()),('guard.txt',GUARD)]:
                with sftp.open(folder+'/'+filename,'wx') as f:
                    sftp.chmod(folder+'/'+filename,0o644);f.write(data)
                with sftp.open(folder+'/'+filename,'rb') as f:
                    if hashlib.sha256(f.read()).digest()!=hashlib.sha256(data).digest():raise ValueError('Uploaded bytes differ')
            opener=urllib.request.build_opener(receipt.probe.NoRedirect)
            try:
                with opener.open(url,timeout=20) as response:status=response.status
            except urllib.error.HTTPError as error:status=error.code
            if status!=401:raise ValueError('Anonymous guard access was not denied')
        except BaseException:
            for filename in ['guard.txt','.htaccess']:
                try:
                    if not stat.S_ISREG(sftp.lstat(folder+'/'+filename).st_mode):raise ValueError('Unexpected temporary file')
                    sftp.remove(folder+'/'+filename)
                except FileNotFoundError:pass
            sftp.rmdir(folder)
            raise
        return {'guard_url':url,'prepare_run':env['GITHUB_RUN_ID'],'anonymous_denied':True,
            'existing_preview_authentication_reused':True,'server_key_uploaded':False,'database_accessed':False,
            'form_submission_enabled':False,'existing_public_pages_modified':False}
    print(json.dumps(receipt.route.connection.main(operation)))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Owner browser guard preparation stopped: '+type(error).__name__)
