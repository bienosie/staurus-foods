-- Public buyer claims are reviewed before they can create or join a company identity.
-- No public intake activation, counterparty verification or payment authority is granted.
begin;
create table public.sf_buyer_applications (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=12000),
  status text not null default 'submitted' check(status in ('submitted','contacting','awaiting_details','closed','converted')),
  next_action text not null default 'Establish contact and review buyer identity' check(length(trim(next_action)) between 1 and 2000),
  next_action_at timestamptz not null default(now()+interval '2 days'),
  review_note text not null default '' check(length(review_note)<=2000),
  enquiry_id uuid unique references public.sf_enquiries(id),
  identity_check jsonb not null default '{}'::jsonb,
  reviewed_by uuid references auth.users(id),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check((status='converted')=(enquiry_id is not null))
);
create index sf_buyer_application_follow_up on public.sf_buyer_applications(status,next_action_at);
create table public.sf_buyer_application_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.sf_buyer_applications(id),
  version integer not null,
  snapshot jsonb not null,
  actor_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(application_id,version)
);
create function sf_private.buyer_application_history() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.sf_buyer_application_history(application_id,version,snapshot,actor_id)
  values(new.id,new.version,to_jsonb(new),auth.uid());
  return new;
end $$;
revoke all on function sf_private.buyer_application_history() from public,anon,authenticated,service_role;
do $$ declare t text; begin
  foreach t in array array['sf_buyer_applications','sf_buyer_application_history'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy staff_read on public.%I for select to authenticated using ((select public.sf_access_role()) in (''viewer'',''editor'',''admin''))',t);
  end loop;
end $$;
create trigger version_change before update on public.sf_buyer_applications for each row execute function sf_private.touch_enquiry();
create trigger buyer_application_history after insert or update on public.sf_buyer_applications for each row execute function sf_private.buyer_application_history();

create function public.sf_submit_buyer_application(p_request_id uuid,p_payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous public.sf_buyer_applications%rowtype; k text; v text;
begin
  if p_request_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>12000 then
    raise exception 'Invalid buyer application' using errcode='22023'; end if;
  for k,v in select key,value from jsonb_each_text(p_payload) loop
    if k not in ('name','company','email','destination','commodity','quantity','type','requirements','privacy_confirmation','privacy_version','source','utm')
      or (k<>'utm' and (jsonb_typeof(p_payload->k)<>'string' or length(v)>(case when k='requirements' then 6000 else 500 end) or v ~ '[[:cntrl:]]')) then
      raise exception 'Invalid buyer application field' using errcode='22023'; end if;
  end loop;
  foreach k in array array['name','company','email','destination','commodity','quantity','requirements','type'] loop
    if length(trim(coalesce(p_payload->>k,'')))=0 then raise exception 'Required buyer application field' using errcode='22023'; end if;
  end loop;
  if length(p_payload->>'email')>254 or (p_payload->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_payload->>'commodity' not in ('Dried hibiscus flowers','Sesame seeds','Soya beans','Raw cashew nuts','Cocoa beans','Shea butter','Other dry agricultural commodity')
    or p_payload->>'type' not in ('Product quotation','Sample request','Long-term sourcing discussion')
    or p_payload->>'privacy_confirmation' is distinct from 'Accepted'
    or p_payload->>'privacy_version' is distinct from '2026-12-10'
    or p_payload->>'source' is distinct from 'buyer-website'
    or coalesce(jsonb_typeof(p_payload->'utm'),'')<>'object' or octet_length((p_payload->'utm')::text)>2000 then
    raise exception 'Invalid buyer contact, permission or source' using errcode='22023'; end if;
  for k,v in select key,value from jsonb_each_text(p_payload->'utm') loop
    if k not in ('utm_source','utm_medium','utm_campaign','utm_content','utm_term') or jsonb_typeof(p_payload->'utm'->k)<>'string' or length(v)>150 or v ~ '[[:cntrl:]]' then
      raise exception 'Invalid source attribution' using errcode='22023'; end if;
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,3));
  select * into previous from public.sf_buyer_applications where request_id=p_request_id;
  if found then
    if previous.payload<>p_payload then raise exception 'Request already used for different details' using errcode='PT409'; end if;
    return previous.request_id;
  end if;
  insert into public.sf_buyer_applications(request_id,payload) values(p_request_id,p_payload);
  return p_request_id;
end $$;
revoke all on function public.sf_submit_buyer_application(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.sf_submit_buyer_application(uuid,jsonb) to service_role;

create function public.sf_review_buyer_application(p_id uuid,p_version integer,p_status text,p_note text,p_next_action text,p_next_action_at timestamptz) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform sf_private.require_supplier_editor('{}');
  if p_status is null or p_status not in ('contacting','awaiting_details','closed') or length(trim(coalesce(p_note,''))) not between 1 and 2000
    or length(trim(coalesce(p_next_action,''))) not between 1 and 2000 or p_next_action_at is null or not isfinite(p_next_action_at) then
    raise exception 'Record review, next action and date' using errcode='22023'; end if;
  update public.sf_buyer_applications set status=p_status,review_note=p_note,next_action=p_next_action,next_action_at=p_next_action_at,reviewed_by=auth.uid()
  where id=p_id and version=p_version and status<>'converted';
  if not found then raise exception 'Buyer application changed. Refresh before saving.' using errcode='PT409'; end if;
end $$;
revoke all on function public.sf_review_buyer_application(uuid,integer,text,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.sf_review_buyer_application(uuid,integer,text,text,text,timestamptz) to authenticated;

create function public.sf_convert_buyer_application(p_id uuid,p_version integer,p_organisation_id uuid,p_legal_name text,p_country text,p_contact_id uuid,p_identity_confirmed boolean,p_note text,p_next_action text,p_next_action_at timestamptz) returns uuid
language plpgsql security definer set search_path='' as $$
declare a public.sf_buyer_applications%rowtype; org public.sf_organisations%rowtype; person public.sf_contacts%rowtype; org_id uuid; person_id uuid; result uuid;
begin
  perform sf_private.require_supplier_editor('{}');
  select * into a from public.sf_buyer_applications where id=p_id for update;
  if not found or a.version<>p_version or a.status not in ('contacting','awaiting_details') then raise exception 'Review or refresh the buyer application first' using errcode='PT409'; end if;
  if p_identity_confirmed is distinct from true or length(trim(coalesce(p_note,''))) not between 1 and 2000
    or length(trim(coalesce(p_legal_name,''))) not between 1 and 500 or length(trim(coalesce(p_country,''))) not between 1 and 120
    or length(trim(coalesce(p_next_action,''))) not between 1 and 2000 or p_next_action_at is null or not isfinite(p_next_action_at) then
    raise exception 'Record checked identity, contact, country and next action' using errcode='22023'; end if;
  if p_organisation_id is null then
    if p_contact_id is not null then raise exception 'Contact must belong to the selected company' using errcode='22023'; end if;
    -- A same-name/country collision must be resolved by explicit staff selection.
    insert into public.sf_organisations(legal_name,country) values(trim(p_legal_name),trim(p_country)) returning id into org_id;
  else
    select * into org from public.sf_organisations where id=p_organisation_id for share;
    if not found or org.legal_name is distinct from p_legal_name or org.country is distinct from p_country then
      raise exception 'Refresh and confirm the selected company identity' using errcode='22023'; end if;
    org_id=org.id;
  end if;
  if p_contact_id is null then
    -- No automatic reuse based on a claimed email address, even within a chosen company.
    insert into public.sf_contacts(organisation_id,name,business_email,lawful_basis)
    values(org_id,trim(a.payload->>'name'),lower(trim(a.payload->>'email')),'Buyer enquiry follow-up; privacy notice acknowledged. Not marketing consent.') returning id into person_id;
  else
    select * into person from public.sf_contacts where id=p_contact_id for share;
    if not found or person.organisation_id<>org_id or lower(person.business_email) is distinct from lower(trim(a.payload->>'email')) then
      raise exception 'Confirm the contact and email within the selected company' using errcode='22023'; end if;
    person_id=person.id;
  end if;
  insert into public.sf_enquiries(contact_id,commodity,quantity,specification,destination,source,utm,next_action_at)
  values(person_id,a.payload->>'commodity',trim(a.payload->>'quantity'),trim(a.payload->>'requirements'),trim(a.payload->>'destination'),a.payload->>'source',a.payload->'utm',p_next_action_at) returning id into result;
  insert into public.sf_party_roles(organisation_id,role) values(org_id,'buyer') on conflict do nothing;
  insert into public.sf_activities(enquiry_id,action_type,notes,next_action_at)
  values(result,'buyer_application_reviewed','Application reference: '||a.request_id||'. Identity/contact review is recorded in application history. Next action: '||p_next_action,p_next_action_at);
  update public.sf_buyer_applications set status='converted',enquiry_id=result,review_note=p_note,next_action=p_next_action,next_action_at=p_next_action_at,reviewed_by=auth.uid(),
    identity_check=jsonb_build_object('organisation_id',org_id,'contact_id',person_id,'legal_name',trim(p_legal_name),'country',trim(p_country),'confirmed_by',auth.uid(),'confirmed_at',now(),'confirmation','identity_and_contact_review_only') where id=p_id;
  return result;
end $$;
revoke all on function public.sf_convert_buyer_application(uuid,integer,uuid,text,text,uuid,boolean,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.sf_convert_buyer_application(uuid,integer,uuid,text,text,uuid,boolean,text,text,timestamptz) to authenticated;
notify pgrst, 'reload schema';
commit;
