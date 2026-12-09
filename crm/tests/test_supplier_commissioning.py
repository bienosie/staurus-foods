import importlib.util
import io
import json
from pathlib import Path
import stat
from types import SimpleNamespace
import unittest
from unittest.mock import patch

def module(name, path):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).parents[1]/'scripts'/path)
    result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result
route=module('supplier_route','foods-preview-route.py')
backup=module('supplier_fresh_backup','backup-before-supplier.py')

class FakeSftp:
    def __init__(self):self.files={};self.dirs={route.HOME+'/'+p for p in ['preview-site','public_html','private-auth']}
    def normalize(self,p):return route.HOME if p=='.' else p
    def lstat(self,p):
        if p in self.dirs:return SimpleNamespace(st_mode=stat.S_IFDIR|0o755)
        if p in self.files:return SimpleNamespace(st_mode=stat.S_IFREG|0o600)
        raise FileNotFoundError(2,'missing')
    def open(self,p,mode):return io.BytesIO(self.files[p])

class SupplierCommissioning(unittest.TestCase):
    def test_confirmed_sftp_mapping_checks_prior_release_and_rejects_unsafe_writes(self):
        sftp=FakeSftp();sftp.files[route.HOME+'/private-auth/.htpasswd.txt']=b'NEVER READ'
        prefix=route.HOME+'/preview-site/crm-'+route.KNOWN
        files={name:route.preview.hosting.sha256(name.encode()) for name in route.preview.http_check.FILES|route.preview.http_check.RECOVERY_FILES}
        for name in files:sftp.files[prefix+'/'+name]=name.encode()
        sftp.files[prefix+'/release.json']=json.dumps({'source_sha':route.KNOWN,'files':files}).encode()
        mapped=route.inspect(sftp)
        self.assertEqual(mapped.normalize(route.preview.PREVIEW),route.preview.PREVIEW)
        for p in [route.preview.PRODUCTION+'/x',route.APACHE+'/private-auth/x',route.preview.PREVIEW+'/../public_html/x','/tmp/x']:
            with self.assertRaises(ValueError):mapped.path(p,write=True)
        sftp.files[prefix+'/app.js']=b'tampered'
        with self.assertRaises(ValueError):route.inspect(sftp)
    def test_wrong_account_rejected(self):
        sftp=FakeSftp();sftp.normalize=lambda p:'/home/another-account'
        with self.assertRaises(ValueError):route.inspect(sftp)
    def test_fresh_backup_refuses_wrong_target_and_full_storage_before_export(self):
        env={'GITHUB_REPOSITORY':'bienosie/staurus-foods','GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm','FOODS_REPOSITORY_PUBLIC':'true','SFTP_HOST':'ssh.gb.stackcp.com','SFTP_USER':'staurusfoods.com','SFTP_VERIFIED_RSA_ONLY':'true'}
        with patch.object(backup.daily.hosted,'capture') as capture:
            with self.assertRaises(ValueError):backup.run({**env,'FOODS_REPOSITORY_PUBLIC':'false'})
            with patch.object(backup.daily.storage.connection,'main',side_effect=lambda fn:fn(object())),patch.object(backup.daily,'prepare',return_value=backup.daily.MAX_TOTAL):
                with self.assertRaises(ValueError):backup.run(env)
            capture.assert_not_called()

if __name__=='__main__':unittest.main()
