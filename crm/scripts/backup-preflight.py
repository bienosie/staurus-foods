#!/usr/bin/env python3
"""Read-only Foods credential/schema check; no dump, mail, mutation or secret output."""
import importlib.util
import json
import os
from pathlib import Path
import ssl
import subprocess
import sys
import tempfile

spec = importlib.util.spec_from_file_location('foods_backup', Path(__file__).with_name('encrypted-backup.py'))
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)

SQL = """
begin read only;
set local statement_timeout = '15s';
select json_build_object(
  'server_version', current_setting('server_version_num')::integer,
  'read_only', current_setting('transaction_read_only') = 'on',
  'tables_present', count(*),
  'tables_readable', count(*) filter (where has_table_privilege(c.oid, 'SELECT'))
)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and (n.nspname, c.relname) in (
 ('public','sf_organisations'), ('public','sf_contacts'),
 ('public','sf_enquiries'), ('public','sf_samples'),
 ('public','sf_quotes'), ('public','sf_activities'),
 ('sf_private','staff'), ('sf_private','intake_requests'),
 ('sf_private','audit_events'), ('auth','users'));
rollback;
"""


def password_line(password, host, user):
    if not password or any(ch in password for ch in '\r\n\0'):
        raise backup.BackupError('Database password is missing or contains an unsupported line break.')
    escaped = password.replace('\\', '\\\\').replace(':', '\\:')
    return f'{host}:5432:postgres:{user}:{escaped}\n'


def failure_category(diagnostic):
    """Return only fixed labels, never interpolate server messages or credentials."""
    diagnostic = diagnostic.lower()
    if 'certificate' in diagnostic:
        return 'TLS verification'
    if 'no password supplied' in diagnostic or 'password file' in diagnostic:
        return 'password-file delivery'
    if 'password authentication failed' in diagnostic:
        return 'saved password rejected by Supabase'
    if 'tenant or user not found' in diagnostic:
        return 'pooler project routing'
    if 'authentication' in diagnostic or 'password' in diagnostic:
        return 'database authentication'
    return 'network or database access'


def check(environ, run=subprocess.run):
    # Explicitly opt into the dashboard-verified IPv4 session pooler. No free-form URL.
    host, user = backup.connection_target({'SF_CRM_BACKUP_CONNECTION': 'session'})
    with tempfile.TemporaryDirectory(prefix='foods-preflight-') as directory:
        passfile = Path(directory) / 'pgpass'
        with open(passfile, 'x', opener=lambda path, flags: os.open(path, flags, 0o600)) as stream:
            stream.write(password_line(environ.get('FOODS_BACKUP_DATABASE_PASSWORD', ''), host, user))
        # Docker receives only this read-only file, never the secret in argv or its environment.
        command = ['docker', 'run', '--rm', '--read-only', '--cap-drop=ALL',
                   '--user', f'{os.getuid()}:{os.getgid()}',
                   '--security-opt=no-new-privileges', '-i',
                   '--mount', f'type=bind,src={directory},dst=/foods-auth,readonly']
        root_cert = 'system'
        if environ.get('SF_CRM_BACKUP_ROOT_CERT'):
            try:
                cert = Path(environ['SF_CRM_BACKUP_ROOT_CERT']).resolve(strict=True)
                pem = cert.read_text()
                if 'PRIVATE KEY' in pem or pem.count('BEGIN CERTIFICATE') != 1:
                    raise ValueError('not one public certificate')
                ssl.PEM_cert_to_DER_cert(pem.strip())
            except (OSError, ValueError, UnicodeError):
                raise backup.BackupError('Use the verified public Supabase root certificate.') from None
            command += ['--mount', f'type=bind,src={cert},dst=/foods-ca/root.crt,readonly']
            root_cert = '/foods-ca/root.crt'
        for name, value in {'PGHOST': host, 'PGPORT': '5432', 'PGDATABASE': 'postgres',
                            'PGUSER': user, 'PGPASSFILE': '/foods-auth/pgpass',
                            'PGSSLMODE': 'verify-full', 'PGSSLROOTCERT': root_cert,
                            'PGCONNECT_TIMEOUT': '15', 'PGAPPNAME': 'foods-backup-preflight',
                            'PGOPTIONS': '-c default_transaction_read_only=on'}.items():
            command += ['--env', f'{name}={value}']
        command += ['postgres:17', 'sh', '-c',
                    'test -r "$PGPASSFILE" || exit 42; exec psql -X -qAt --no-password -v ON_ERROR_STOP=1']
        clean_env = {k: v for k, v in environ.items()
                     if not k.startswith('PG') and k not in ('FOODS_BACKUP_DATABASE_PASSWORD', 'DATABASE_URL')}
        result = run(command, input=SQL, text=True, capture_output=True, timeout=60, env=clean_env)
        if result.returncode:
            category = 'password-file delivery' if result.returncode == 42 else failure_category(result.stderr)
            raise backup.BackupError(f'Preflight failed at {category}; no backup or database changes made.')
        try:
            data = json.loads(result.stdout)
            if (data['read_only'] is not True or data['tables_present'] != 10 or
                    data['tables_readable'] != 10 or not 170000 <= data['server_version'] < 180000):
                raise ValueError('unexpected schema/version')
        except (ValueError, KeyError, TypeError):
            raise backup.BackupError('Unexpected Foods schema, permissions or server version; no export attempted.') from None
        return {'project_ref': backup.PROJECT, 'connection': 'session',
                'tls_mode': 'verify-full', 'read_only': True,
                'server_version': data['server_version'], 'required_tables_readable': 10,
                'backup_created': False, 'restore_verified': False}


if __name__ == '__main__':
    try:
        print(json.dumps(check(os.environ)))
    except (backup.BackupError, OSError, subprocess.SubprocessError) as error:
        print(str(error) if isinstance(error, backup.BackupError) else
              'Preflight could not complete; no backup or database changes made.', file=sys.stderr)
        sys.exit(1)
