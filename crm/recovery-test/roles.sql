-- Recovery-target scaffolding only. Source global roles/passwords were not backed up.
-- No login credentials, remote access, role bypass for ordinary staff or production claims.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator nologin noinherit;
grant anon, authenticated, service_role to authenticator;
create role supabase_admin nologin superuser;
create role supabase_auth_admin nologin;
create role supabase_storage_admin nologin;
create role supabase_realtime_admin nologin;
create role supabase_read_only_user nologin;
create role supabase_replication_admin nologin;
create role supabase_functions_admin nologin;
create role dashboard_user nologin;
create role pgbouncer nologin;
