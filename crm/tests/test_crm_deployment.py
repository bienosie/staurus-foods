import hashlib
import importlib.util
import io
import json
from pathlib import Path
import stat
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('crm_deploy', Path(__file__).parents[1] / 'scripts/deploy-staging.py')
deployment = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deployment)


class MemorySFTP:
    def __init__(self):
        self.nodes = {deployment.PREVIEW: None, deployment.PRODUCTION: None,
                      deployment.AUTH_FILE: b'private-auth-fixture'}
        self.writes = []
        self.fail_on = None

    def lstat(self, path):
        if path not in self.nodes:
            raise FileNotFoundError(2, 'Missing fixture')
        return SimpleNamespace(st_mode=stat.S_IFDIR if self.nodes[path] is None else stat.S_IFREG)

    def normalize(self, path): return path
    def mkdir(self, path):
        if path in self.nodes: raise FileExistsError(path)
        self.nodes[path] = None
        self.writes.append(('mkdir', path))

    def open(self, path, mode):
        if mode == 'rb': return io.BytesIO(self.nodes[path])
        if path.endswith(self.fail_on or '/never'): raise OSError('Fixture transport failure')
        owner = self
        class Writer(io.BytesIO):
            def close(self):
                owner.nodes[path] = self.getvalue()
                owner.writes.append(('write', path))
                super().close()
        return Writer()

    def rename(self, source, destination):
        if destination in self.nodes: raise FileExistsError(destination)
        for path in list(self.nodes):
            if path == source or path.startswith(source + '/'):
                self.nodes[destination + path[len(source):]] = self.nodes.pop(path)
        self.writes.append(('rename', destination))


class CRMDeployment(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.bundle = Path(self.temp.name)
        self.manifest = {'mode': 'crm-staging', 'source_sha': 'a' * 40, 'files': {}}
        # Derive deployable application files from the real builder, not the deployer's allowlist.
        # This catches a new screen being built but accidentally omitted from deployment validation.
        web_files = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
            'import {webFiles} from "./crm/scripts/build-staging.mjs"; console.log(JSON.stringify(webFiles));'],
            cwd=Path(__file__).resolve().parents[2], text=True))
        for name in set(web_files) | {'config.js', 'robots.txt', '.htaccess', 'supply.html', 'supplier-privacy.html', 'supplier-registration.js', 'supplier-registration.css'}:
            data = (f'AuthUserFile {deployment.AUTH_FILE}\nRequire valid-user\n' if name == '.htaccess' else 'fixture ' + name).encode()
            (self.bundle / name).write_bytes(data)
            self.manifest['files'][name] = hashlib.sha256(data).hexdigest()
        (self.bundle / 'release.json').write_text(json.dumps(self.manifest))
        self.sftp = MemorySFTP()
        self.environment = patch.dict('os.environ', {'PREVIEW_DIR': deployment.PREVIEW,
            'PRODUCTION_DIR': deployment.PRODUCTION, 'PREVIEW_PROTECTION_VERIFIED': 'true'})
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def test_protection_first_immutable_release_and_no_production_writes(self):
        deployment.deploy(self.sftp, self.bundle)
        writes = self.sftp.writes.copy()
        self.assertTrue(writes[1][1].endswith('/.htaccess'))
        self.assertTrue(all(path.startswith(deployment.PREVIEW + '/') for _, path in writes))
        self.assertEqual(writes[-1], ('rename', deployment.PREVIEW + '/crm-' + 'a' * 40))
        deployment.deploy(self.sftp, self.bundle)
        self.assertEqual(self.sftp.writes, writes)
        self.assertEqual(self.sftp.nodes[deployment.AUTH_FILE], b'private-auth-fixture')

    def test_incomplete_upload_is_not_published(self):
        self.sftp.fail_on = 'recovery.js'
        with self.assertRaises(OSError): deployment.deploy(self.sftp, self.bundle)
        self.assertNotIn(deployment.PREVIEW + '/crm-' + 'a' * 40, self.sftp.nodes)
        self.assertFalse(any(action == 'rename' for action, _ in self.sftp.writes))
        with self.assertRaises(ValueError): deployment.deploy(self.sftp, self.bundle)

    def test_changed_local_content_or_wrong_root_rejected_before_writes(self):
        with patch.dict('os.environ', {'PREVIEW_DIR': deployment.PRODUCTION}):
            with self.assertRaises(ValueError): deployment.deploy(self.sftp, self.bundle)
        (self.bundle / 'recovery.js').write_text('changed')
        with self.assertRaises(ValueError): deployment.deploy(self.sftp, self.bundle)
        self.assertEqual(self.sftp.writes, [])

    def test_existing_release_is_not_replaced_after_remote_tampering(self):
        deployment.deploy(self.sftp, self.bundle)
        self.sftp.nodes[deployment.PREVIEW + '/crm-' + 'a' * 40 + '/recovery.js'] = b'changed'
        writes = self.sftp.writes.copy()
        with self.assertRaises(ValueError): deployment.deploy(self.sftp, self.bundle)
        self.assertEqual(self.sftp.writes, writes)


if __name__ == '__main__': unittest.main()
