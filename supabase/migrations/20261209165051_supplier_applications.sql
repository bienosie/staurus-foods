-- Supplier applications are claims. Only staff can turn one into an unqualified supplier.
-- Public submission is server-relayed and remains disabled until separately commissioned.
begin;
alter table public.sf_contacts alter column business_email drop not null;
alter table public.sf_contacts add constraint sf_contact_route check (
  business_email is not null or telephone ~ '^\+[1-9][0-9]{7,14}$');
create unique index sf_phone_contact_identity on public.sf_contacts(organisation_id,telephone) where business_email is null;

create table public.sf_supplier_applications (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=12000),
  status text not null default 'submitted' check (status in ('submitted','contacting','awaiting_details','closed','converted')),
  next_action text not null default 'Review identity and establish contact' check (length(trim(next_action)) between 1 and 2000),
  next_action_at timestamptz not null default (now()+interval '2 days'),
  review_note text not null default '' check(length(review_note)<=2000),
  supplier_id uuid references public.sf_suppliers(id),
  reviewed_by uuid references auth.users(id),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status='converted')=(supplier_id is not null))
);
create index sf_application_follow_up on public.sf_supplier_applications(status,next_action_at);
create table public.sf_supplier_application_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.sf_supplier_applications(id),
  version integer not null,
  snapshot jsonb not null,
  actor_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index sf_application_history_parent on public.sf_supplier_application_history(application_id,version);
create function sf_private.application_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.sf_supplier_application_history(application_id,version,snapshot,actor_id)
  values(new.id,new.version,to_jsonb(new),auth.uid());
  return new;
end $$;
revoke all on function sf_private.application_history() from public,anon,authenticated,service_role;
do $$ declare t text; begin
  foreach t in array array['sf_supplier_applications','sf_supplier_application_history'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy staff_read on public.%I for select to authenticated using ((select public.sf_access_role()) in (''viewer'',''editor'',''admin''))',t);
  end loop;
end $$;
create trigger version_change before update on public.sf_supplier_applications for each row execute function sf_private.touch_enquiry();
create trigger application_history after insert or update on public.sf_supplier_applications for each row execute function sf_private.application_history();

create function public.sf_submit_supplier_application(p_request_id uuid,p_payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare old public.sf_supplier_applications%rowtype; result uuid; k text; v text;
begin
  -- Only the relay role has EXECUTE. Authenticated staff use the same form in tests
  -- through an isolated relay, never by receiving the server key.
  if p_request_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>12000 then
    raise exception 'Invalid application' using errcode='22023'; end if;
  for k,v in select key,value from jsonb_each_text(p_payload) loop
    if k not in ('company','country','contact_name','contact_role','email','telephone','supplier_type','sourcing_locations','commodity','quantity','availability','source','utm','contact_permission','privacy_version')
      or (k<>'utm' and (jsonb_typeof(p_payload->k)<>'string' or length(v)>500 or v ~ '[[:cntrl:]]')) then
      raise exception 'Invalid application field' using errcode='22023'; end if;
  end loop;
  foreach k in array array['company','country','contact_name','contact_role','supplier_type','sourcing_locations','commodity','quantity','availability'] loop
    if length(trim(coalesce(p_payload->>k,'')))=0 then raise exception 'Required application field' using errcode='22023'; end if;
  end loop;
  if length(p_payload->>'country')>120 or p_payload->>'supplier_type' not in ('producer','aggregator','processor','exporter','other')
    or p_payload->>'commodity' not in ('Dried hibiscus flowers','Sesame seeds','Soya beans','Raw cashew nuts','Cocoa beans','Shea butter','Other dry agricultural commodity')
    or p_payload->>'contact_permission' is distinct from 'application_follow_up'
    or p_payload->>'privacy_version' is distinct from '2026-12-09'
    or p_payload->>'source' is distinct from 'supplier-website'
    or coalesce(jsonb_typeof(p_payload->'utm'),'')<>'object' or octet_length((p_payload->'utm')::text)>2000 then
    raise exception 'Invalid source, permission or commodity' using errcode='22023'; end if;
  if coalesce(p_payload->>'email','')<>'' and (length(p_payload->>'email')>254 or (p_payload->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Invalid email' using errcode='22023'; end if;
  if coalesce(p_payload->>'telephone','')<>'' and (p_payload->>'telephone') !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Include telephone country code' using errcode='22023'; end if;
  if coalesce(p_payload->>'email','')='' and coalesce(p_payload->>'telephone','')='' then raise exception 'Contact route required' using errcode='22023'; end if;
  for k,v in select key,value from jsonb_each_text(p_payload->'utm') loop
    if k not in ('utm_source','utm_medium','utm_campaign','utm_content','utm_term') or jsonb_typeof(p_payload->'utm'->k)<>'string' or length(v)>150 or v ~ '[[:cntrl:]]' then
      raise exception 'Invalid source attribution' using errcode='22023'; end if;
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,2));
  select * into old from public.sf_supplier_applications where request_id=p_request_id;
  if found then
    if old.payload<>p_payload then raise exception 'Request already used for different details' using errcode='PT409'; end if;
    return old.request_id;
  end if;
  insert into public.sf_supplier_applications(request_id,payload) values(p_request_id,p_payload) returning request_id into result;
  return result;
end $$;
revoke all on function public.sf_submit_supplier_application(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.sf_submit_supplier_application(uuid,jsonb) to service_role;

create function public.sf_review_supplier_application(p_id uuid,p_version integer,p_status text,p_note text,p_next_action text,p_next_action_at timestamptz) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform sf_private.require_supplier_editor('{}');
  if p_status not in ('contacting','awaiting_details','closed') or p_status is null or length(trim(coalesce(p_note,''))) not between 1 and 2000 then
    raise exception 'Record the review and next action' using errcode='22023'; end if;
  update public.sf_supplier_applications set status=p_status,review_note=p_note,next_action=p_next_action,next_action_at=p_next_action_at,reviewed_by=auth.uid()
  where id=p_id and version=p_version and status<>'converted';
  if not found then raise exception 'Application changed. Refresh before saving.' using errcode='PT409'; end if;
end $$;
revoke all on function public.sf_review_supplier_application(uuid,integer,text,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.sf_review_supplier_application(uuid,integer,text,text,text,timestamptz) to authenticated;

create or replace function public.sf_create_supplier(p_request_id uuid,p_payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous sf_private.supplier_requests%rowtype; org_id uuid; person_id uuid; supplier_id uuid; org public.sf_organisations%rowtype;
begin
  perform sf_private.require_supplier_editor(p_payload);
  if p_request_id is null then raise exception 'Request ID required' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,1));
  select * into previous from sf_private.supplier_requests where request_id=p_request_id;
  if found then
    if previous.payload<>p_payload then raise exception 'Request ID already used for different details' using errcode='22023'; end if;
    return previous.supplier_id;
  end if;
  if p_payload->>'contact_permission' is distinct from 'application_follow_up' then raise exception 'Record permission to follow up this application' using errcode='22023'; end if;
  org_id=nullif(p_payload->>'organisation_id','')::uuid;
  if org_id is null then
    -- Never merge a same-name/country organisation implicitly. A unique collision
    -- requires explicit staff selection of the existing identity.
    insert into public.sf_organisations(legal_name,country)
    values(trim(p_payload->>'company'),trim(p_payload->>'country')) returning id into org_id;
  else
    select * into org from public.sf_organisations where id=org_id;
    if not found or org.legal_name is distinct from p_payload->>'company' or org.country is distinct from p_payload->>'country' then
      raise exception 'Confirm the existing company identity before linking' using errcode='22023';
    end if;
  end if;
  if nullif(trim(p_payload->>'email'),'') is null then
    select id into person_id from public.sf_contacts where organisation_id=org_id and business_email is null and telephone=trim(coalesce(p_payload->>'telephone',''));
    if person_id is not null and not exists(select 1 from public.sf_contacts where id=person_id and name=trim(p_payload->>'contact_name')) then
      raise exception 'Existing phone contact differs. Reconcile before linking' using errcode='22023'; end if;
  end if;
  if person_id is null then
  insert into public.sf_contacts(organisation_id,name,business_email,telephone,lawful_basis)
  values(org_id,trim(p_payload->>'contact_name'),nullif(lower(trim(p_payload->>'email')),''),trim(coalesce(p_payload->>'telephone','')),
    'Supplier application follow-up permission recorded by staff. Not marketing consent.')
  on conflict (organisation_id,lower(business_email)) do nothing returning id into person_id;
  if person_id is null then
    select id into person_id from public.sf_contacts where organisation_id=org_id and lower(business_email)=nullif(lower(trim(p_payload->>'email')),'');
    if not exists(select 1 from public.sf_contacts where id=person_id and name=trim(p_payload->>'contact_name') and telephone=trim(coalesce(p_payload->>'telephone',''))) then
      raise exception 'Existing contact differs. Reconcile contact identity before linking' using errcode='22023';
    end if;
  end if;
  end if;
  insert into public.sf_suppliers(organisation_id,contact_id,supplier_type,sourcing_locations,handling_notes,source,next_action,next_action_at)
  values(org_id,person_id,p_payload->>'supplier_type',trim(p_payload->>'sourcing_locations'),coalesce(p_payload->>'handling_notes',''),
    trim(p_payload->>'source'),trim(p_payload->>'next_action'),(p_payload->>'next_action_at')::timestamptz) returning id into supplier_id;
  insert into public.sf_party_roles(organisation_id,role) values(org_id,'supplier') on conflict do nothing;
  insert into sf_private.supplier_requests values(p_request_id,p_payload,supplier_id,now());
  return supplier_id;
end $$;
revoke all on function public.sf_create_supplier(uuid,jsonb) from public,anon;
grant execute on function public.sf_create_supplier(uuid,jsonb) to authenticated;

create function public.sf_convert_supplier_application(p_id uuid,p_version integer,p_organisation_id uuid,p_note text,p_next_action text,p_next_action_at timestamptz) returns uuid
language plpgsql security definer set search_path='' as $$
declare a public.sf_supplier_applications%rowtype; s uuid;
begin
  perform sf_private.require_supplier_editor('{}');
  select * into a from public.sf_supplier_applications where id=p_id for update;
  if not found or a.version<>p_version or a.status not in ('contacting','awaiting_details') then raise exception 'Review or refresh the application first' using errcode='PT409'; end if;
  if length(trim(coalesce(p_note,''))) not between 1 and 2000 then raise exception 'Record identity and contact checks' using errcode='22023'; end if;
  s=public.sf_create_supplier(a.id,jsonb_build_object(
    'organisation_id',p_organisation_id,'company',a.payload->>'company','country',a.payload->>'country',
    'contact_name',a.payload->>'contact_name','email',a.payload->>'email','telephone',a.payload->>'telephone',
    'supplier_type',a.payload->>'supplier_type','sourcing_locations',a.payload->>'sourcing_locations',
    'source','supplier-website','next_action',p_next_action,'next_action_at',p_next_action_at,
    'contact_permission','application_follow_up',
    'handling_notes','Application reference: '||a.request_id||'. Commodity, quantity and availability are self-declared; see original application.'));
  update public.sf_supplier_applications set status='converted',supplier_id=s,review_note=p_note,next_action=p_next_action,next_action_at=p_next_action_at,reviewed_by=auth.uid() where id=p_id;
  return s;
end $$;
revoke all on function public.sf_convert_supplier_application(uuid,integer,uuid,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.sf_convert_supplier_application(uuid,integer,uuid,text,text,timestamptz) to authenticated;
notify pgrst, 'reload schema';
commit;
