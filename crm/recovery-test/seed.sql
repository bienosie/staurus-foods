insert into auth.users values ('00000000-0000-4000-8000-000000000001');
insert into sf_private.staff values ('00000000-0000-4000-8000-000000000001','admin',true);
insert into public.sf_organisations(id,legal_name) values ('10000000-0000-4000-8000-000000000001','CI fixture only');
insert into public.sf_contacts(id,organisation_id,name,business_email,lawful_basis) values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Synthetic','fixture@example.invalid','Synthetic only');
insert into public.sf_enquiries(id,contact_id,commodity,quantity,specification,destination) values
('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Dried hibiscus flowers','1 kg','Test only','Test only');

-- Both historical buyer-only and current supplier/application schemas are tested.
do $$ begin
  if to_regclass('public.sf_supplier_applications') is not null then
    perform set_config('request.jwt.claims','{}',true);
    perform public.sf_submit_supplier_application('40000000-0000-4000-8000-000000000001',
      '{"company":"SYNTHETIC RECOVERY SUPPLIER","country":"Nigeria","contact_name":"Test contact","contact_role":"Owner","email":"","telephone":"+2348000000000","supplier_type":"producer","sourcing_locations":"Test only","commodity":"Dried hibiscus flowers","quantity":"Unknown","availability":"To confirm","source":"supplier-website","utm":{},"contact_permission":"application_follow_up","privacy_version":"2026-12-09"}'::jsonb);
    perform set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}',true);
    perform public.sf_review_supplier_application(id,1,'contacting','Synthetic contact check','Test next action','2027-01-10') from public.sf_supplier_applications limit 1;
    perform public.sf_convert_supplier_application(id,2,null,'Synthetic identity check','Test next action','2027-01-10') from public.sf_supplier_applications limit 1;
  end if;
end $$;
