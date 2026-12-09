#!/usr/bin/env python3
"""Small read-only Foods database/access check. No login or privileged key."""
import json
import sys
import urllib.error
import urllib.request

URL = 'https://fpseihhfrkhpbmpahqgm.supabase.co/rest/v1/sf_enquiries?select=id&limit=0'
PUBLIC_KEY = 'sb_publishable_88jdiBAo13pn4rigd6QyOw_LdYze293'


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def check(open_url=None):
    open_url = open_url or urllib.request.build_opener(NoRedirect()).open
    request = urllib.request.Request(URL, headers={'apikey': PUBLIC_KEY, 'Accept': 'application/json'})
    try:
        with open_url(request, timeout=20):
            raise ValueError('Unexpected anonymous access: review database permissions.')
    except urllib.error.HTTPError as error:
        try:
            data = json.loads(error.read(4096))
        except (ValueError, UnicodeError):
            raise ValueError('Foods API returned an unexpected response.') from None
        if error.code != 401 or data.get('code') != '42501':
            raise ValueError('Foods database health/access check failed.') from None
    return {'project_ref': 'fpseihhfrkhpbmpahqgm', 'database_responding': True,
            'anonymous_table_access_denied': True, 'buyer_rows_requested': 0,
            'availability_guaranteed': False}


if __name__ == '__main__':
    try:
        print(json.dumps(check()))
    except (ValueError, OSError) as error:
        print(str(error) if isinstance(error, ValueError) else 'Foods health check could not connect.', file=sys.stderr)
        sys.exit(1)
