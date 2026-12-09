import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('sftp_preflight', Path(__file__).parents[1] / 'scripts/sftp_preflight.py')
sftp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sftp)


class CloudNextRsaPin(unittest.TestCase):
    def test_unconfirmed_key_is_rejected_before_authentication(self):
        key = Mock()
        key.asbytes.return_value = b'unconfirmed public key'
        key.get_name.return_value = 'ssh-rsa'
        with self.assertRaises(ValueError):
            sftp.verified_rsa_options(key)

    def test_only_verified_rsa_sha2_negotiation_remains(self):
        import base64
        key = Mock()
        key.asbytes.return_value = b'fixture'
        key.get_name.return_value = 'ssh-rsa'
        digest = base64.b64decode('KlbVjzb5BI2vyBtX3kK0ZDSCdHAQLWZpIC15HD+26xU=')
        with patch('hashlib.sha256') as sha:
            sha.return_value.digest.return_value = digest
            disabled = sftp.verified_rsa_options(key)['keys']
            self.assertIn('ssh-ed25519', disabled)
            self.assertIn('ssh-rsa', disabled)
            self.assertNotIn('rsa-sha2-256', disabled)
            self.assertNotIn('rsa-sha2-512', disabled)
            key.get_name.return_value = 'ssh-ed25519'
            with self.assertRaises(ValueError):
                sftp.verified_rsa_options(key)


if __name__ == '__main__':
    unittest.main()
