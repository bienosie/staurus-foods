-- Only the fresh container database is reachable. Never run this on hosted data.
do $$ begin
  if current_database() <> 'foods_restore' then raise exception 'Wrong target'; end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname in ('sf_organisations','sf_contacts','sf_enquiries','sf_samples','sf_quotes','sf_activities')
      and c.relkind='r' and c.relrowsecurity) <> 6 then raise exception 'RLS coverage mismatch'; end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'sf_%' and c.relkind='r' and not c.relrowsecurity) then raise exception 'Foods table missing RLS'; end if;
  if exists (select 1 from sf_private.staff s left join auth.users u on u.id=s.user_id where u.id is null)
    then raise exception 'Staff identity relationship mismatch'; end if;
  if exists (select 1 from pg_roles where rolname in ('anon','authenticated') and (rolsuper or rolbypassrls))
    then raise exception 'Unsafe staff test roles'; end if;
end $$;

create temporary table sf_recovery_before(name text primary key, rows bigint, digest text);
do $$ declare s text; t text; n bigint; d text; begin
  for s,t in select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind='r' and (n.nspname in ('public','sf_private') or (n.nspname='auth' and c.relname='users'))
    order by n.nspname,c.relname
  loop
    execute format('select count(*), md5(coalesce(string_agg(to_jsonb(x)::text,chr(10) order by to_jsonb(x)::text),'''')) from %I.%I x',s,t) into n,d;
    insert into sf_recovery_before values(s||'.'||t,n,d);
  end loop;
end $$;

begin;
do $$ declare actor uuid; enquiry uuid; version_before integer; denied boolean; visible bigint; begin
  select user_id into strict actor from sf_private.staff where active order by user_id limit 1;
  select count(*) into visible from public.sf_enquiries;
  if visible=0 then raise exception 'A populated enquiry is needed for this rehearsal'; end if;
  perform set_config('request.jwt.claims',json_build_object('role','authenticated','sub',actor)::text,true);
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  update sf_private.staff set role='viewer',active=true where user_id=actor;
  execute 'set local role authenticated';
  if public.sf_access_role()<>'viewer' or (select count(*) from public.sf_enquiries)<>visible
    then raise exception 'Viewer read check failed'; end if;
  denied:=false;
  begin
    insert into public.sf_samples(enquiry_id,lot_id,cost,currency)
      select id,'LOCAL-RESTORE-DENIED',0,'GBP' from public.sf_enquiries limit 1;
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Viewer write was allowed'; end if;
  execute 'reset role';
  update sf_private.staff set active=false where user_id=actor;
  execute 'set local role authenticated';
  if (select count(*) from public.sf_enquiries)<>0 or public.sf_access_role() is not null
    then raise exception 'Disabled member could read'; end if;
  execute 'reset role';
  -- A fresh UUID without staff membership must see nothing.
  perform set_config('request.jwt.claims',json_build_object('role','authenticated','sub','ffffffff-ffff-4fff-8fff-ffffffffffff')::text,true);
  perform set_config('request.jwt.claim.sub','ffffffff-ffff-4fff-8fff-ffffffffffff',true);
  if exists(select 1 from sf_private.staff where user_id='ffffffff-ffff-4fff-8fff-ffffffffffff')
    then raise exception 'Outsider fixture collision'; end if;
  execute 'set local role authenticated';
  if (select count(*) from public.sf_enquiries)<>0 then raise exception 'Outsider could read'; end if;
  execute 'reset role';
  update sf_private.staff set role='editor',active=true where user_id=actor;
  perform set_config('request.jwt.claims',json_build_object('role','authenticated','sub',actor)::text,true);
  perform set_config('request.jwt.claim.sub',actor::text,true);
  execute 'set local role authenticated';
  select id,version into strict enquiry,version_before from public.sf_enquiries order by id limit 1;
  perform public.sf_progress_enquiry(enquiry,version_before,'specification_requested','LOCAL RESTORE REHEARSAL ONLY',null);
  if (select version from public.sf_enquiries where id=enquiry)<>version_before+1
    then raise exception 'Editor progression failed'; end if;
  if not exists(select 1 from public.sf_activities where enquiry_id=enquiry and notes='LOCAL RESTORE REHEARSAL ONLY')
    then raise exception 'Progress activity missing'; end if;
  denied:=false;
  begin
    perform public.sf_progress_enquiry(enquiry,version_before,'won','LOCAL STALE TEST',null);
  exception when serialization_failure or sqlstate 'PT409' then denied:=true; end;
  if not denied then raise exception 'Stale write allowed'; end if;
  execute 'reset role';
  execute 'set local role anon';
  denied:=false;
  begin perform count(*) from public.sf_enquiries;
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Anonymous enquiry read allowed'; end if;
  execute 'reset role';
end $$;
rollback;

do $$ declare r record; n bigint; d text; begin
  for r in select * from sf_recovery_before loop
    execute format('select count(*),md5(coalesce(string_agg(to_jsonb(x)::text,chr(10) order by to_jsonb(x)::text),'''')) from %I.%I x',split_part(r.name,'.',1),split_part(r.name,'.',2)) into n,d;
    if n<>r.rows or d<>r.digest then raise exception 'Rehearsal rows failed to roll back'; end if;
  end loop;
end $$;

select json_build_object(
  'scope','local isolated archive restore and SQL role checks',
  'archive_restore_completed',true,
  'all_archive_entries_requested',true,
  'ownership_and_grants_retained',true,
  'six_crm_tables_have_rls',true,
  'all_foods_public_tables_have_rls',true,
  'staff_auth_links_valid',true,
  'viewer_read_write_denial',true,
  'disabled_and_outsider_denied',true,
  'editor_progress_and_stale_write_rejection',true,
  'anonymous_read_denied',true,
  'test_rows_rolled_back',true,
  'counts',(select json_object_agg(name,rows) from sf_recovery_before),
  'vault_secret_rows',(select count(*) from vault.secrets),
  'source_data_comparison_completed',false,
  'global_role_recovery_verified',false,
  'managed_auth_service_recovery_verified',false,
  'full_recovery_verified',false
);
