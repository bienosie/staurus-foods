import importlib.util
import io
from pathlib import Path
import unittest
import urllib.error
from unittest.mock import Mock

spec = importlib.util.spec_from_file_location('foods_health', Path(__file__).parents[1] / 'scripts/foods-healthcheck.py')
health = importlib.util.module_from_spec(spec)
spec.loader.exec_module(health)


class FoodsHealthCheck(unittest.TestCase):
    def test_only_expected_database_permission_denial_is_healthy(self):
        def denied(request, timeout):
            self.assertEqual(request.full_url, health.URL)
            self.assertIn('limit=0', request.full_url)
            self.assertEqual(timeout, 20)
            raise urllib.error.HTTPError(request.full_url, 401, '', {}, io.BytesIO(b'{"code":"42501"}'))
        self.assertTrue(health.check(denied)['database_responding'])

    def test_gateway_auth_pause_and_server_errors_are_not_healthy(self):
        for status, body in [(401,b'{"code":"invalid_key"}'),(540,b'{}'),(500,b'{}'),(302,b'')]:
            with self.subTest(status=status):
                def failed(*args, **kwargs):
                    raise urllib.error.HTTPError(health.URL, status, '', {}, io.BytesIO(body))
                with self.assertRaises(ValueError):
                    health.check(failed)

    def test_anonymous_success_is_a_security_failure(self):
        response = Mock()
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        with self.assertRaises(ValueError):
            health.check(lambda *a, **k: response)
        response.read.assert_not_called()

    def test_credentials_cannot_follow_a_redirect(self):
        self.assertIsNone(health.NoRedirect().redirect_request(None,None,302,'',{},'https://elsewhere.invalid'))
