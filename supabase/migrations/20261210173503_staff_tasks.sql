-- Internal delegation does not grant staff access or counterparty approval.
begin;
create table public.sf_staff_tasks (
 id uuid primary key default gen_random_uuid(),request_id uuid not null unique,initial_request jsonb not null,
 subject_type text not null check(subject_type in ('general','buyer_application','supplier_application','enquiry','supplier')),
 subject_id uuid,check((subject_type='general')=(subject_id is null)),
 title text not null check(length(trim(title)) between 1 and 300),
 assigned_to uuid not null references auth.users(id),assigned_by uuid not null references auth.users(id),
 due_on date not null check(isfinite(due_on)),repeat_months integer not null default 0 check(repeat_months in (0,3)),
 status text not null default 'open' check(status in ('open','in_progress','blocked','completed','cancelled')),
 assignment_note text not null check(length(trim(assignment_note)) between 1 and 2000),progress_note text not null default '' check(length(progress_note)<=2000),
 last_completed_at timestamptz,version integer not null default 1,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index sf_task_due on public.sf_staff_tasks(assigned_to,status,due_on);
create table public.sf_staff_task_history (
 id uuid primary key default gen_random_uuid(),task_id uuid not null references public.sf_staff_tasks(id),version integer not null,
 snapshot jsonb not null,actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),unique(task_id,version)
);
create function sf_private.staff_task_history() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.sf_staff_task_history(task_id,version,snapshot,actor_id) values(new.id,new.version,to_jsonb(new),auth.uid());return new;end $$;
revoke all on function sf_private.staff_task_history() from public,anon,authenticated,service_role;
create trigger task_version before update on public.sf_staff_tasks for each row execute function sf_private.touch_enquiry();
create trigger task_history after insert or update on public.sf_staff_tasks for each row execute function sf_private.staff_task_history();
do $$ declare t text;begin foreach t in array array['sf_staff_tasks','sf_staff_task_history'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy staff_read on public.%I for select to authenticated using ((select public.sf_access_role()) in (''viewer'',''editor'',''admin''))',t);
end loop;end $$;
create function public.sf_task_colleagues() returns table(user_id uuid,business_email text,is_me boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if coalesce(public.sf_access_role(),'') not in ('viewer','editor','admin') then raise exception 'Staff access required' using errcode='42501';end if;
 return query select s.user_id,u.email::text,s.user_id=auth.uid() from sf_private.staff s join auth.users u on u.id=s.user_id
 where s.active and s.role in ('editor','admin') order by lower(u.email),s.user_id;
end $$;
revoke all on function public.sf_task_colleagues() from public,anon,authenticated,service_role;
grant execute on function public.sf_task_colleagues() to authenticated;
create function sf_private.check_task_assignment(p_title text,p_assignee uuid,p_due_on date,p_repeat integer,p_note text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.sf_access_role() is distinct from 'admin' then raise exception 'Admin assignment required' using errcode='42501';end if;
 if length(trim(coalesce(p_title,''))) not between 1 and 300 or length(trim(coalesce(p_note,''))) not between 1 and 2000
 or p_due_on is null or not isfinite(p_due_on) or p_repeat is null or p_repeat not in (0,3)
 or not exists(select 1 from sf_private.staff where user_id=p_assignee and active and role in ('editor','admin'))
 then raise exception 'Choose an active colleague, task, date and note' using errcode='22023';end if;
end $$;
revoke all on function sf_private.check_task_assignment(text,uuid,date,integer,text) from public,anon,authenticated,service_role;
create function public.sf_create_staff_task(p_request_id uuid,p_subject_type text,p_subject_id uuid,p_title text,p_assignee uuid,p_due_on date,p_repeat integer,p_note text) returns uuid
language plpgsql security definer set search_path='' as $$
declare old public.sf_staff_tasks%rowtype;initial jsonb;result uuid;found_subject boolean=false;
begin
 perform sf_private.check_task_assignment(p_title,p_assignee,p_due_on,p_repeat,p_note);
 if p_request_id is null or p_subject_type is null or p_subject_type not in ('general','buyer_application','supplier_application','enquiry','supplier')
 or ((p_subject_type='general') is distinct from (p_subject_id is null)) then raise exception 'Invalid task subject' using errcode='22023';end if;
 case p_subject_type
 when 'general' then found_subject=true;
 when 'buyer_application' then select exists(select 1 from public.sf_buyer_applications where id=p_subject_id) into found_subject;
 when 'supplier_application' then select exists(select 1 from public.sf_supplier_applications where id=p_subject_id) into found_subject;
 when 'enquiry' then select exists(select 1 from public.sf_enquiries where id=p_subject_id) into found_subject;
 when 'supplier' then select exists(select 1 from public.sf_suppliers where id=p_subject_id) into found_subject;
 end case;
 if not found_subject then raise exception 'Task subject unavailable' using errcode='22023';end if;
 initial=jsonb_build_object('subject_type',p_subject_type,'subject_id',p_subject_id,'title',trim(p_title),'assigned_to',p_assignee,'due_on',p_due_on,'repeat_months',p_repeat,'note',trim(p_note));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,7));
 select * into old from public.sf_staff_tasks where request_id=p_request_id;
 if found then
  if old.initial_request<>initial then raise exception 'Task reference already used' using errcode='PT409';end if;return old.id;
 end if;
 insert into public.sf_staff_tasks(request_id,initial_request,subject_type,subject_id,title,assigned_to,assigned_by,due_on,repeat_months,assignment_note)
 values(p_request_id,initial,p_subject_type,p_subject_id,trim(p_title),p_assignee,auth.uid(),p_due_on,p_repeat,trim(p_note)) returning id into result;
 return result;
end $$;
revoke all on function public.sf_create_staff_task(uuid,text,uuid,text,uuid,date,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.sf_create_staff_task(uuid,text,uuid,text,uuid,date,integer,text) to authenticated;
create function public.sf_assign_staff_task(p_id uuid,p_version integer,p_title text,p_assignee uuid,p_due_on date,p_repeat integer,p_note text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform sf_private.check_task_assignment(p_title,p_assignee,p_due_on,p_repeat,p_note);
 update public.sf_staff_tasks set title=trim(p_title),assigned_to=p_assignee,assigned_by=auth.uid(),due_on=p_due_on,repeat_months=p_repeat,assignment_note=trim(p_note)
 where id=p_id and version=p_version and status not in ('completed','cancelled');
 if not found then raise exception 'Task changed or is closed' using errcode='PT409';end if;
end $$;
revoke all on function public.sf_assign_staff_task(uuid,integer,text,uuid,date,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.sf_assign_staff_task(uuid,integer,text,uuid,date,integer,text) to authenticated;
create function public.sf_progress_staff_task(p_id uuid,p_version integer,p_status text,p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare task public.sf_staff_tasks%rowtype;r text=public.sf_access_role();
begin
 if coalesce(r,'') not in ('editor','admin') then raise exception 'Editor access required' using errcode='42501';end if;
 select * into task from public.sf_staff_tasks where id=p_id for update;
 if not found or task.version<>p_version or task.status in ('completed','cancelled') then raise exception 'Task changed or is closed' using errcode='PT409';end if;
 if (r<>'admin' and task.assigned_to<>auth.uid()) or (p_status='cancelled' and r<>'admin') then raise exception 'Task belongs to another colleague or needs Admin' using errcode='42501';end if;
 if p_status is null or p_status not in ('open','in_progress','blocked','completed','cancelled') or length(trim(coalesce(p_note,''))) not between 1 and 2000 then raise exception 'Record progress and a note' using errcode='22023';end if;
 update public.sf_staff_tasks set status=case when p_status='completed' and repeat_months=3 then 'open' else p_status end,
 progress_note=trim(p_note),last_completed_at=case when p_status='completed' then now() else last_completed_at end,
 due_on=case when p_status='completed' and repeat_months=3 then (current_date+interval '3 months')::date else due_on end
 where id=p_id;
end $$;
revoke all on function public.sf_progress_staff_task(uuid,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.sf_progress_staff_task(uuid,integer,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
