-- Staff-recorded requirements, separate from original intake and buyer verification.
begin;
create table public.sf_buyer_requirements (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null unique references public.sf_enquiries(id),
  details jsonb not null check(jsonb_typeof(details)='object' and octet_length(details::text)<=16000),
  source_reference text not null check(length(trim(source_reference)) between 1 and 1000),
  checked_on date not null,
  next_action text not null check(length(trim(next_action)) between 1 and 2000),
  next_action_at timestamptz not null,
  recorded_by uuid not null references auth.users(id),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.sf_buyer_requirement_history (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid not null references public.sf_buyer_requirements(id),
  version integer not null,
  snapshot jsonb not null,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(requirement_id,version)
);
create function sf_private.buyer_requirement_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.sf_buyer_requirement_history(requirement_id,version,snapshot,actor_id)
  values(new.id,new.version,to_jsonb(new),auth.uid());
  return new;
end $$;
revoke all on function sf_private.buyer_requirement_history() from public,anon,authenticated,service_role;
create trigger version_change before update on public.sf_buyer_requirements for each row execute function sf_private.touch_enquiry();
create trigger requirement_history after insert or update on public.sf_buyer_requirements for each row execute function sf_private.buyer_requirement_history();
do $$ declare t text; begin
  foreach t in array array['sf_buyer_requirements','sf_buyer_requirement_history'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy staff_read on public.%I for select to authenticated using ((select public.sf_access_role()) in (''viewer'',''editor'',''admin''))',t);
    execute format('create trigger audit_change after insert or update or delete on public.%I for each row execute function sf_private.audit_change()',t);
  end loop;
end $$;

create function public.sf_save_buyer_requirement(
  p_enquiry_id uuid,p_enquiry_version integer,p_version integer,p_details jsonb,p_source_reference text,
  p_checked_on date,p_next_action text,p_next_action_at timestamptz
) returns uuid language plpgsql security definer set search_path='' as $$
declare current_row public.sf_buyer_requirements%rowtype; k text; v text; result uuid;
begin
  if coalesce(public.sf_access_role(),'') not in ('editor','admin') then
    raise exception 'Staff editor access required' using errcode='42501'; end if;
  if p_enquiry_version is null or p_enquiry_version<1 or p_version is null or p_version<0 or p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>16000
    or p_source_reference is null or length(trim(p_source_reference)) not between 1 and 1000
    or p_checked_on is null or p_checked_on>current_date
    or p_next_action is null or length(trim(p_next_action)) not between 1 and 2000 or p_next_action_at is null
    or not isfinite(p_next_action_at) or not isfinite(p_checked_on) then
    raise exception 'Source, check date and next action required' using errcode='22023'; end if;
  for k,v in select key,value from jsonb_each_text(p_details) loop
    if k not in ('intended_use','grade','quantity','quantity_unit','frequency','destination_country','destination_port','delivery_from','delivery_to','packaging','mandatory_specification','preferences','documents','payment_discussion')
      or jsonb_typeof(p_details->k)<>'string' or length(v)>2000 or v ~ '[\x00-\x08\x0b\x0c\x0e-\x1f]' then
      raise exception 'Invalid requirement field' using errcode='22023'; end if;
  end loop;
  -- Blank means not yet established, never zero demand or a guessed default.
  if coalesce(p_details->>'quantity','')<>'' and (p_details->>'quantity') !~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' then
    raise exception 'Invalid quantity' using errcode='22023'; end if;
  if coalesce(p_details->>'quantity','')<>'' and (p_details->>'quantity')::numeric<=0 then
    raise exception 'Quantity must be positive' using errcode='22023'; end if;
  if coalesce(p_details->>'quantity_unit','') not in ('','kg','tonne') or coalesce(p_details->>'frequency','') not in ('','one_off','weekly','monthly','quarterly','annual','other') then
    raise exception 'Invalid unit or frequency' using errcode='22023'; end if;
  if (coalesce(p_details->>'quantity','')='') <> (coalesce(p_details->>'quantity_unit','')='') then
    raise exception 'Quantity and unit must be recorded together' using errcode='22023'; end if;
  foreach k in array array['delivery_from','delivery_to'] loop
    v:=coalesce(p_details->>k,'');
    if v<>'' then
      if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid delivery date' using errcode='22023'; end if;
      begin perform v::date; exception when datetime_field_overflow or invalid_datetime_format then
        raise exception 'Invalid delivery date' using errcode='22023'; end;
    end if;
  end loop;
  if coalesce(p_details->>'delivery_from','')<>'' and coalesce(p_details->>'delivery_to','')<>'' and
     (p_details->>'delivery_from')::date>(p_details->>'delivery_to')::date then
    raise exception 'Delivery window is reversed' using errcode='22023'; end if;
  -- Lock the existing enquiry as well, serialising concurrent first saves and
  -- follow-up updates. No public caller can use this as an intake route.
  perform 1 from public.sf_enquiries where id=p_enquiry_id and version=p_enquiry_version for update;
  if not found then raise exception 'Enquiry unavailable' using errcode='PT409'; end if;
  select * into current_row from public.sf_buyer_requirements where enquiry_id=p_enquiry_id for update;
  if found then
    if current_row.version<>p_version then raise exception 'Refresh changed requirements' using errcode='PT409'; end if;
    update public.sf_buyer_requirements set details=p_details,source_reference=trim(p_source_reference),checked_on=p_checked_on,
      next_action=trim(p_next_action),next_action_at=p_next_action_at,recorded_by=auth.uid()
      where id=current_row.id returning id into result;
  else
    if p_version<>0 then raise exception 'Refresh requirements' using errcode='PT409'; end if;
    insert into public.sf_buyer_requirements(enquiry_id,details,source_reference,checked_on,next_action,next_action_at,recorded_by)
      values(p_enquiry_id,p_details,trim(p_source_reference),p_checked_on,trim(p_next_action),p_next_action_at,auth.uid()) returning id into result;
  end if;
  update public.sf_enquiries set next_action_at=p_next_action_at where id=p_enquiry_id;
  insert into public.sf_activities(enquiry_id,action_type,notes,actor_id)
    values(p_enquiry_id,'note','Buyer requirements recorded. Next action: '||trim(p_next_action),auth.uid());
  return result;
end $$;
revoke all on function public.sf_save_buyer_requirement(uuid,integer,integer,jsonb,text,date,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.sf_save_buyer_requirement(uuid,integer,integer,jsonb,text,date,text,timestamptz) to authenticated;
commit;
