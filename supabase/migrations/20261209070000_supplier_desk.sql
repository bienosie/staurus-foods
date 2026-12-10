-- Additive private Supplier desk. Apply only after isolated checks and backup.
-- Public registration is deliberately not enabled by this migration.
begin;
create table public.sf_party_roles (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.sf_organisations(id),
  role text not null check (role in ('buyer','supplier')),
  unique (organisation_id,role)
);
insert into public.sf_party_roles(organisation_id,role)
select distinct c.organisation_id,'buyer' from public.sf_contacts c
join public.sf_enquiries e on e.contact_id=c.id;
create function sf_private.buyer_party_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.sf_party_roles(organisation_id,role)
  select organisation_id,'buyer' from public.sf_contacts where id=new.contact_id
  on conflict do nothing;
  return new;
end $$;
revoke all on function sf_private.buyer_party_role() from public;
create trigger sf_buyer_party_role after insert on public.sf_enquiries for each row execute function sf_private.buyer_party_role();

create table public.sf_suppliers (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null unique references public.sf_organisations(id),
  contact_id uuid not null references public.sf_contacts(id),
  supplier_type text not null check (supplier_type in ('producer','aggregator','processor','exporter','other')),
  sourcing_locations text not null check (length(trim(sourcing_locations)) between 1 and 1000),
  handling_notes text not null default '' check (length(handling_notes)<=2000),
  source text not null check (length(trim(source)) between 1 and 100),
  status text not null default 'submitted' check (status in ('submitted','under_review','evidence_requested','qualified','suspended','rejected')),
  qualification_scope text not null default '' check (length(qualification_scope)<=2000),
  qualification_evidence_id uuid,
  qualification_evidence_version integer,
  next_action text not null check (length(trim(next_action)) between 1 and 2000),
  next_action_at timestamptz not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sf_supplier_follow_up on public.sf_suppliers(next_action_at);
create table public.sf_supplier_offers (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.sf_suppliers(id),
  lot_reference text not null check (length(trim(lot_reference)) between 1 and 200),
  commodity text not null check (commodity in ('Dried hibiscus flowers','Sesame seeds','Soya beans','Raw cashew nuts','Cocoa beans','Shea butter','Other dry agricultural commodity')),
  grade text not null default '' check (length(grade)<=200),
  specification text not null default '' check (length(specification)<=6000),
  available_quantity numeric(16,3) check (available_quantity>=0 and available_quantity<1000000000000),
  capacity_quantity numeric(16,3) check (capacity_quantity>=0 and capacity_quantity<1000000000000),
  capacity_period text check (capacity_period in ('week','month','season','year')),
  quantity_unit text not null check (quantity_unit in ('kg','tonne')),
  moq numeric(16,3) check (moq>0 and moq<1000000000000),
  available_from date,
  available_until date,
  packaging text not null default '' check (length(packaging)<=1000),
  lead_time_days integer check (lead_time_days between 0 and 3650),
  price numeric(16,4) check (price>0 and price<1000000000000),
  currency text check (currency ~ '^[A-Z]{3}$'),
  price_basis text check (price_basis in ('kg','tonne')),
  incoterm text check (incoterm in ('EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP')),
  named_place text check (length(trim(named_place)) between 1 and 300),
  quoted_on date,
  valid_until date,
  status text not null default 'indicative' check (status in ('indicative','available','withdrawn','exhausted')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id,lot_reference),
  unique (id,supplier_id),
  check ((capacity_quantity is null)=(capacity_period is null)),
  check (available_from is null or available_until is null or available_until>=available_from),
  check (status<>'available' or (available_quantity is not null and available_quantity>0 and available_until is not null)),
  check ((price is null and currency is null and price_basis is null and incoterm is null and named_place is null and quoted_on is null and valid_until is null)
    or (price is not null and currency is not null and price_basis is not null and incoterm is not null and named_place is not null and quoted_on is not null and valid_until is not null and valid_until>=quoted_on))
);
create table public.sf_supplier_evidence (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.sf_suppliers(id),
  offer_id uuid,
  assertion text not null check (length(trim(assertion)) between 1 and 2000),
  evidence_level text not null check (evidence_level in ('self_declared','document_seen','issuer_confirmed','physically_inspected')),
  source_reference text not null check (length(trim(source_reference)) between 1 and 1000),
  issued_on date,
  expires_on date,
  checked_on date not null check (checked_on<=current_date),
  outcome text not null check (outcome in ('supported','unclear','contradicted')),
  limits text not null check (length(trim(limits)) between 1 and 2000),
  reviewer_id uuid not null references auth.users(id),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (offer_id,supplier_id) references public.sf_supplier_offers(id,supplier_id),
  check (issued_on is null or issued_on<=checked_on),
  check (expires_on is null or issued_on is null or expires_on>=issued_on)
);
create index sf_supplier_evidence_parent on public.sf_supplier_evidence(supplier_id);
create index sf_supplier_evidence_offer on public.sf_supplier_evidence(offer_id);
alter table public.sf_suppliers add foreign key (qualification_evidence_id) references public.sf_supplier_evidence(id);
create table public.sf_supplier_history (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.sf_suppliers(id),
  entity text not null,
  entity_id uuid not null,
  version integer not null,
  snapshot jsonb not null,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index sf_supplier_history_parent on public.sf_supplier_history(supplier_id,created_at);
create table sf_private.supplier_requests (
  request_id uuid primary key,
  payload jsonb not null,
  supplier_id uuid not null references public.sf_suppliers(id),
  created_at timestamptz not null default now()
);
revoke all on sf_private.supplier_requests from public,anon,authenticated;

create function sf_private.supplier_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.sf_supplier_history(supplier_id,entity,entity_id,version,snapshot,actor_id)
  values(case when tg_table_name='sf_suppliers' then new.id else (to_jsonb(new)->>'supplier_id')::uuid end,
    tg_table_name,new.id,new.version,to_jsonb(new),auth.uid());
  return new;
end $$;
revoke all on function sf_private.supplier_history() from public;
do $$ declare t text; begin
  foreach t in array array['sf_party_roles','sf_suppliers','sf_supplier_offers','sf_supplier_evidence','sf_supplier_history'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy staff_read on public.%I for select to authenticated using ((select public.sf_access_role()) in (''viewer'',''editor'',''admin''))',t);
    execute format('create trigger audit_change after insert or update or delete on public.%I for each row execute function sf_private.audit_change()',t);
    if t in ('sf_suppliers','sf_supplier_offers','sf_supplier_evidence') then
      execute format('create trigger version_change before update on public.%I for each row execute function sf_private.touch_enquiry()',t);
      execute format('create trigger supplier_history after insert or update on public.%I for each row execute function sf_private.supplier_history()',t);
    end if;
  end loop;
end $$;

-- A changed/expired supporting record invalidates the displayed qualification.
create view public.sf_supplier_directory with (security_invoker=true) as
select s.*,o.legal_name,o.country,c.name as contact_name,c.business_email,c.telephone,
case when s.status='qualified' and not coalesce(
  e.supplier_id=s.id and e.offer_id is null and e.version=s.qualification_evidence_version
  and e.evidence_level<>'self_declared' and e.outcome='supported'
  and (e.expires_on is null or e.expires_on>=current_date),false)
then 'review_required' else s.status end as effective_status
from public.sf_suppliers s join public.sf_organisations o on o.id=s.organisation_id
join public.sf_contacts c on c.id=s.contact_id
left join public.sf_supplier_evidence e on e.id=s.qualification_evidence_id;
revoke all on public.sf_supplier_directory from public,anon,authenticated;
grant select on public.sf_supplier_directory to authenticated;

create function sf_private.require_supplier_editor(p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  if coalesce(public.sf_access_role(),'') not in ('editor','admin') then raise exception 'Editor access required' using errcode='42501'; end if;
  if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>20000 then raise exception 'Invalid supplier details' using errcode='22023'; end if;
end $$;
revoke all on function sf_private.require_supplier_editor(jsonb) from public,anon,authenticated;

create function public.sf_create_supplier(p_request_id uuid,p_payload jsonb) returns uuid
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
  insert into public.sf_contacts(organisation_id,name,business_email,telephone,lawful_basis)
  values(org_id,trim(p_payload->>'contact_name'),lower(trim(p_payload->>'email')),trim(coalesce(p_payload->>'telephone','')),
    'Supplier application follow-up permission recorded by staff. Not marketing consent.')
  on conflict (organisation_id,lower(business_email)) do nothing returning id into person_id;
  if person_id is null then
    select id into person_id from public.sf_contacts where organisation_id=org_id and lower(business_email)=lower(trim(p_payload->>'email'));
    if not exists(select 1 from public.sf_contacts where id=person_id and name=trim(p_payload->>'contact_name') and telephone=trim(coalesce(p_payload->>'telephone',''))) then
      raise exception 'Existing contact differs. Reconcile contact identity before linking' using errcode='22023';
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

create function public.sf_review_supplier(p_id uuid,p_version integer,p_payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare evidence public.sf_supplier_evidence%rowtype;
begin
  perform sf_private.require_supplier_editor(p_payload);
  -- Serialize reviews and evidence/offer updates for this supplier.
  perform 1 from public.sf_suppliers where id=p_id and version=p_version for update;
  if not found then raise exception 'Record changed or unavailable. Refresh before saving' using errcode='PT409'; end if;
  if p_payload->>'status'='qualified' then
    select * into evidence from public.sf_supplier_evidence where id=(p_payload->>'qualification_evidence_id')::uuid
      and supplier_id=p_id and offer_id is null and evidence_level<>'self_declared' and outcome='supported'
      and (expires_on is null or expires_on>=current_date);
    if not found or length(trim(coalesce(p_payload->>'qualification_scope','')))=0 then
      raise exception 'Current supporting supplier evidence and a qualification scope are required' using errcode='22023';
    end if;
  end if;
  update public.sf_suppliers set status=p_payload->>'status',next_action=trim(p_payload->>'next_action'),
    supplier_type=coalesce(p_payload->>'supplier_type',supplier_type),
    sourcing_locations=coalesce(p_payload->>'sourcing_locations',sourcing_locations),
    handling_notes=coalesce(p_payload->>'handling_notes',handling_notes),
    next_action_at=(p_payload->>'next_action_at')::timestamptz,
    qualification_scope=case when p_payload->>'status'='qualified' then p_payload->>'qualification_scope' else '' end,
    qualification_evidence_id=evidence.id,qualification_evidence_version=evidence.version
  where id=p_id;
end $$;
revoke all on function public.sf_review_supplier(uuid,integer,jsonb) from public,anon;
grant execute on function public.sf_review_supplier(uuid,integer,jsonb) to authenticated;
-- Offer and evidence RPCs follow. Ordinary table writes remain revoked.

create function public.sf_save_supplier_offer(p_id uuid,p_supplier_id uuid,p_version integer,p_payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare item public.sf_supplier_offers%rowtype;
begin
  perform sf_private.require_supplier_editor(p_payload);
  if p_id is null or p_version is null or p_version<0 or exists(select 1 from jsonb_object_keys(p_payload) k where k<>all(array['lot_reference','commodity','grade','specification','available_quantity','capacity_quantity','capacity_period','quantity_unit','moq','available_from','available_until','packaging','lead_time_days','price','currency','price_basis','incoterm','named_place','quoted_on','valid_until','status'])) then
    raise exception 'Invalid record fields or version' using errcode='22023';
  end if;
  perform 1 from public.sf_suppliers where id=p_supplier_id for update;
  if not found then raise exception 'Supplier unavailable' using errcode='22023'; end if;
  select * into item from jsonb_populate_record(null::public.sf_supplier_offers,'{"grade":"","specification":"","packaging":"","status":"indicative"}'::jsonb || p_payload);
  if p_version=0 then
    insert into public.sf_supplier_offers(id,supplier_id,lot_reference,commodity,grade,specification,available_quantity,capacity_quantity,capacity_period,quantity_unit,moq,available_from,available_until,packaging,lead_time_days,price,currency,price_basis,incoterm,named_place,quoted_on,valid_until,status)
    values(p_id,p_supplier_id,item.lot_reference,item.commodity,item.grade,item.specification,item.available_quantity,item.capacity_quantity,item.capacity_period,item.quantity_unit,item.moq,item.available_from,item.available_until,item.packaging,item.lead_time_days,item.price,item.currency,item.price_basis,item.incoterm,item.named_place,item.quoted_on,item.valid_until,item.status);
  else
    update public.sf_supplier_offers set lot_reference=item.lot_reference,commodity=item.commodity,grade=item.grade,specification=item.specification,available_quantity=item.available_quantity,capacity_quantity=item.capacity_quantity,capacity_period=item.capacity_period,quantity_unit=item.quantity_unit,moq=item.moq,available_from=item.available_from,available_until=item.available_until,packaging=item.packaging,lead_time_days=item.lead_time_days,price=item.price,currency=item.currency,price_basis=item.price_basis,incoterm=item.incoterm,named_place=item.named_place,quoted_on=item.quoted_on,valid_until=item.valid_until,status=item.status
    where id=p_id and supplier_id=p_supplier_id and version=p_version;
    if not found then raise exception 'Record changed or unavailable. Refresh before saving' using errcode='PT409'; end if;
  end if;
  return p_id;
end $$;
revoke all on function public.sf_save_supplier_offer(uuid,uuid,integer,jsonb) from public,anon;
grant execute on function public.sf_save_supplier_offer(uuid,uuid,integer,jsonb) to authenticated;

create function public.sf_save_supplier_evidence(p_id uuid,p_supplier_id uuid,p_version integer,p_payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare item public.sf_supplier_evidence%rowtype;
begin
  perform sf_private.require_supplier_editor(p_payload);
  if p_id is null or p_version is null or p_version<0 or exists(select 1 from jsonb_object_keys(p_payload) k where k<>all(array['offer_id','assertion','evidence_level','source_reference','issued_on','expires_on','checked_on','outcome','limits'])) then
    raise exception 'Invalid record fields or version' using errcode='22023';
  end if;
  perform 1 from public.sf_suppliers where id=p_supplier_id for update;
  if not found then raise exception 'Supplier unavailable' using errcode='22023'; end if;
  select * into item from jsonb_populate_record(null::public.sf_supplier_evidence,p_payload);
  if p_version=0 then
    insert into public.sf_supplier_evidence(id,supplier_id,offer_id,assertion,evidence_level,source_reference,issued_on,expires_on,checked_on,outcome,limits,reviewer_id)
    values(p_id,p_supplier_id,item.offer_id,item.assertion,item.evidence_level,item.source_reference,item.issued_on,item.expires_on,item.checked_on,item.outcome,item.limits,auth.uid());
  else
    update public.sf_supplier_evidence set offer_id=item.offer_id,assertion=item.assertion,evidence_level=item.evidence_level,source_reference=item.source_reference,issued_on=item.issued_on,expires_on=item.expires_on,checked_on=item.checked_on,outcome=item.outcome,limits=item.limits,reviewer_id=auth.uid()
    where id=p_id and supplier_id=p_supplier_id and version=p_version;
    if not found then raise exception 'Record changed or unavailable. Refresh before saving' using errcode='PT409'; end if;
  end if;
  return p_id;
end $$;
revoke all on function public.sf_save_supplier_evidence(uuid,uuid,integer,jsonb) from public,anon;
grant execute on function public.sf_save_supplier_evidence(uuid,uuid,integer,jsonb) to authenticated;

-- Small identity search across both buyer and supplier organisations, under RLS.
create function public.sf_find_supplier_organisations(p_search text) returns setof jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('id',o.id,'legal_name',o.legal_name,'country',o.country,
    'supplier_id',(select s.id from public.sf_suppliers s where s.organisation_id=o.id),
    'contacts',coalesce((select jsonb_agg(jsonb_build_object('name',c.name,'business_email',c.business_email,'telephone',c.telephone))
       from public.sf_contacts c where c.organisation_id=o.id),'[]'::jsonb))
  from public.sf_organisations o
  where length(trim(p_search)) between 2 and 200 and
    (strpos(lower(o.legal_name),lower(trim(p_search)))>0 or exists(select 1 from public.sf_contacts c
       where c.organisation_id=o.id and strpos(lower(c.business_email),lower(trim(p_search)))>0))
  order by o.legal_name,o.id limit 20
$$;
revoke all on function public.sf_find_supplier_organisations(text) from public,anon;
grant execute on function public.sf_find_supplier_organisations(text) to authenticated;
-- A stale business version is an HTTP conflict, not a retryable transaction failure.
-- Apply the same correction to the existing buyer progress RPC, preserving its grants.
-- https://docs.postgrest.org/en/stable/references/errors.html#raise-errors-with-http-status-codes
create or replace function public.sf_progress_enquiry(p_id uuid,p_version integer,p_status text,p_notes text,p_next_action_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.sf_access_role(),'') not in ('editor','admin') then raise exception 'Editor access required' using errcode='42501'; end if;
  if length(trim(coalesce(p_notes,'')))=0 then raise exception 'Record a reason or next action' using errcode='22023'; end if;
  update public.sf_enquiries set status=p_status,next_action_at=p_next_action_at where id=p_id and version=p_version;
  if not found then raise exception 'Enquiry changed or is unavailable. Refresh before saving.' using errcode='PT409'; end if;
  insert into public.sf_activities(enquiry_id,action_type,notes,next_action_at) values(p_id,'stage_'||p_status,p_notes,p_next_action_at);
end $$;
revoke all on function public.sf_progress_enquiry(uuid,integer,text,text,timestamptz) from public, anon;
grant execute on function public.sf_progress_enquiry(uuid,integer,text,text,timestamptz) to authenticated;

notify pgrst, 'reload schema';
commit;
