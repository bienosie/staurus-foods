-- Synthetic, secret-free CI fixture. Never use against a managed database.
create schema auth authorization supabase_auth_admin;
create schema extensions;
create schema graphql authorization supabase_admin;
create schema graphql_public authorization supabase_admin;
create schema realtime authorization supabase_admin;
create schema storage authorization supabase_storage_admin;
create schema pgbouncer authorization pgbouncer;
create extension pg_stat_statements with schema extensions;
create extension pgcrypto with schema extensions;
create extension "uuid-ossp" with schema extensions;
create extension supabase_vault;
create table auth.users(id uuid primary key);
alter table auth.users owner to supabase_auth_admin;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select current_setting('request.jwt.claims',true)::jsonb->>'role'
$$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;
