import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const users={editor:'00000000-0000-4000-8000-000000000001',viewer:'00000000-0000-4000-8000-000000000002',outsider:'00000000-0000-4000-8000-000000000003'};
const payload={name:'Claimed trading contact',company:'SYNTHETIC EXISTING COMPANY',email:'buyer@example.invalid',destination:'Test destination',commodity:'Dried hibiscus flowers',quantity:'2 test units',type:'Product quotation',requirements:'TEST ONLY <img src=x>',privacy_confirmation:'Accepted',privacy_version:'2026-12-10',source:'buyer-website',utm:{utm_source:'synthetic',utm_campaign:'test-only'}};
let organisation,person,otherPerson,request,applicationId,enquiry;
async function identity(name){
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[users[name]||'']);
  await db.exec(`set role ${name==='service'?'service_role':name==='anon'?'anon':'authenticated'}`);
}
const submit=(p=payload,id=crypto.randomUUID())=>db.query('select public.sf_submit_buyer_application($1,$2) id',[id,p]);
const review=(id,version,status='contacting')=>db.query('select public.sf_review_buyer_application($1,$2,$3,$4,$5,$6)',[id,version,status,'TEST: contacted buyer; identity needs reconciliation','Obtain written specification','2027-01-10']);
const convert=(id,version,overrides={})=>{
  const p={organisation:null,name:'SYNTHETIC NEW BUYER',country:'Test company country',contact:null,confirmed:true,note:'TEST ONLY: identity/contact checked against synthetic source; not credit approval',next:'Confirm specification and timing',date:'2027-01-12',...overrides};
  return db.query('select public.sf_convert_buyer_application($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) id',[id,version,p.organisation,p.name,p.country,p.contact,p.confirmed,p.note,p.next,p.date]);
};
before(async()=>{
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;`);
  for(const file of ['../database/001_buyer_crm.sql','../../supabase/migrations/20261119063327_add_shea_butter.sql','../../supabase/migrations/20261209070000_supplier_desk.sql','../../supabase/migrations/20261209165051_supplier_applications.sql','../../supabase/migrations/20261210080000_buyer_requirements.sql','../../supabase/migrations/20261210140000_buyer_applications.sql'])await db.exec(await readFile(new URL(file,import.meta.url),'utf8'));
  for(const [role,id] of Object.entries(users)){await db.query('insert into auth.users values($1)',[id]);if(role!=='outsider')await db.query('insert into sf_private.staff values($1,$2,true)',[id,role]);}
  organisation=(await db.query("insert into public.sf_organisations(legal_name,country,verification_status) values($1,'Test company country','verified') returning id",[payload.company])).rows[0].id;
  person=(await db.query("insert into public.sf_contacts(organisation_id,name,business_email,lawful_basis) values($1,'Existing legal contact',$2,'SYNTHETIC') returning id",[organisation,payload.email])).rows[0].id;
  const other=(await db.query("insert into public.sf_organisations(legal_name,country) values('OTHER SYNTHETIC COMPANY','Elsewhere') returning id")).rows[0].id;
  otherPerson=(await db.query("insert into public.sf_contacts(organisation_id,name,business_email,lawful_basis) values($1,'Other contact',$2,'SYNTHETIC') returning id",[other,payload.email])).rows[0].id;
});
after(()=>db.close());
test('public claims enter only a private queue, preserve source and do not reuse an existing company',async()=>{
  await identity('service');request=crypto.randomUUID();
  assert.equal((await submit(payload,request)).rows[0].id,request);
  assert.equal((await submit(payload,request)).rows[0].id,request);
  await assert.rejects(submit({...payload,quantity:'Changed'},request),{code:'PT409'});
  await assert.rejects(db.query('select * from public.sf_buyer_applications'),{code:'42501'});
  await identity('editor');
  const rows=(await db.query('select * from public.sf_buyer_applications')).rows;
  assert.equal(rows.length,1);applicationId=rows[0].id;assert.deepEqual(rows[0].payload,payload);assert.equal(rows[0].enquiry_id,null);assert.equal(rows[0].status,'submitted');
  assert.equal((await db.query('select * from public.sf_enquiries')).rows.length,0);
  assert.equal((await db.query('select * from public.sf_organisations')).rows.length,2);
  assert.equal((await db.query('select * from public.sf_contacts')).rows.length,2);
});
test('forged qualification, missing consent, malformed fields and attribution are rejected atomically',async()=>{
  await identity('service');
  for(const change of [{status:'verified'},{enquiry_id:crypto.randomUUID()},{email:'not-email'},{company:null},{quantity:''},{name:['bad']},{source:'manual'},{privacy_confirmation:'Marketing'},{privacy_version:'old'},{utm:{token:'bad'}},{utm:{utm_source:[]}}, {type:'Purchase approved'}, {requirements:'x'.repeat(6001)}])await assert.rejects(submit({...payload,...change}),{code:'22023'});
  await assert.rejects(submit([],crypto.randomUUID()),{code:'22023'});
});
test('conversion requires a recorded review, explicit checks, company country and current version',async()=>{
  await identity('editor');
  await assert.rejects(convert(applicationId,1),{code:'PT409'});
  await review(applicationId,1);
  await assert.rejects(review(applicationId,1),{code:'PT409'});
  for(const change of [{confirmed:false},{confirmed:null},{country:''},{name:''},{note:''},{next:''},{date:null},{date:'infinity'}])await assert.rejects(convert(applicationId,2,change),{code:'22023'});
});
test('company and contact collisions require explicit selection, without changing an existing identity',async()=>{
  const chosen={organisation,name:payload.company,country:'Test company country',contact:person};
  await assert.rejects(convert(applicationId,2,{name:payload.company}),{code:'23505'});
  await assert.rejects(convert(applicationId,2,{...chosen,name:'Wrong company'}),{code:'22023'});
  await assert.rejects(convert(applicationId,2,{...chosen,country:'Wrong country'}),{code:'22023'});
  await assert.rejects(convert(applicationId,2,{...chosen,contact:otherPerson}),{code:'22023'});
  await assert.rejects(convert(applicationId,2,{...chosen,contact:null}),{code:'23505'});
  enquiry=(await convert(applicationId,2,chosen)).rows[0].id;
  await assert.rejects(convert(applicationId,2,chosen),{code:'PT409'});
  const row=(await db.query('select * from public.sf_enquiries where id=$1',[enquiry])).rows[0];
  assert.equal(row.contact_id,person);assert.equal(row.status,'new');assert.equal(row.source,'buyer-website');assert.deepEqual(row.utm,payload.utm);assert.equal(row.specification,payload.requirements);
  assert.equal((await db.query('select name from public.sf_contacts where id=$1',[person])).rows[0].name,'Existing legal contact');
  assert.equal((await db.query('select verification_status from public.sf_organisations where id=$1',[organisation])).rows[0].verification_status,'verified');
  const a=(await db.query('select * from public.sf_buyer_applications where id=$1',[applicationId])).rows[0];
  assert.deepEqual(a.payload,payload);assert.equal(a.identity_check.confirmed_by,users.editor);assert.equal(a.identity_check.contact_id,person);
  const history=(await db.query('select * from public.sf_buyer_application_history where application_id=$1 order by version',[applicationId])).rows;
  assert.deepEqual(history.map(h=>h.snapshot.status),['submitted','contacting','converted']);assert.equal(history[0].actor_id,null);assert.equal(history[2].actor_id,users.editor);
  assert.equal((await db.query("select * from public.sf_party_roles where organisation_id=$1 and role='buyer'",[organisation])).rows.length,1);
});
test('new company conversion stays unverified, preserves original claims and creates no commercial approval',async()=>{
  await identity('service');const id=crypto.randomUUID();await submit({...payload,company:'SYNTHETIC CLAIMED NAME'},id);
  await identity('editor');const app=(await db.query('select * from public.sf_buyer_applications where request_id=$1',[id])).rows[0];
  await review(app.id,1);
  const result=(await convert(app.id,2,{note:'x'.repeat(2000),next:'y'.repeat(2000)})).rows[0].id;
  const row=(await db.query('select o.*,e.status from public.sf_enquiries e join public.sf_contacts c on c.id=e.contact_id join public.sf_organisations o on o.id=c.organisation_id where e.id=$1',[result])).rows[0];
  assert.equal(row.verification_status,'unverified');assert.equal(row.status,'new');assert.equal(row.legal_name,'SYNTHETIC NEW BUYER');assert.equal(row.country,'Test company country');
  assert.equal((await db.query('select * from public.sf_quotes')).rows.length,0);
  assert.equal((await db.query('select * from public.sf_samples')).rows.length,0);
  await identity('service');assert.equal((await submit({...payload,company:'SYNTHETIC CLAIMED NAME'},id)).rows[0].id,id);
  await identity('editor');assert.equal((await db.query('select * from public.sf_buyer_application_history where application_id=$1',[app.id])).rows.length,3);
});
test('closed applications cannot convert without a new recorded review',async()=>{
  await identity('service');const id=crypto.randomUUID();await submit({...payload,company:'SYNTHETIC CLOSED'},id);
  await identity('editor');const a=(await db.query('select * from public.sf_buyer_applications where request_id=$1',[id])).rows[0];
  await review(a.id,1,'closed');await assert.rejects(convert(a.id,2),{code:'PT409'});
  await review(a.id,2,'contacting');assert.equal((await db.query('select version from public.sf_buyer_applications where id=$1',[a.id])).rows[0].version,3);
});
test('anonymous, outsider, service and Viewer cannot review or convert; history cannot be forged',async()=>{
  for(const role of ['anon','outsider','viewer','service']){
    await identity(role);await assert.rejects(review(applicationId,3),{code:'42501'});await assert.rejects(convert(applicationId,3),{code:'42501'});
    if(role!=='service')await assert.rejects(submit(),{code:'42501'});
    for(const table of ['sf_buyer_applications','sf_buyer_application_history']){
      await assert.rejects(db.exec(`delete from public.${table}`),{code:'42501'});
      if(['anon','service'].includes(role))await assert.rejects(db.query(`select * from public.${table}`),{code:'42501'});
      else assert.equal((await db.query(`select count(*)::int n from public.${table}`)).rows[0].n>0,role==='viewer');
    }
  }
  await identity('editor');
  await assert.rejects(db.exec("update public.sf_buyer_applications set payload='{}'"),{code:'42501'});
  await assert.rejects(db.exec("update public.sf_buyer_application_history set snapshot='{}'"),{code:'42501'});
  await db.exec('reset role');await db.query('update sf_private.staff set active=false where user_id=$1',[users.editor]);await identity('editor');
  assert.equal((await db.query('select * from public.sf_buyer_applications')).rows.length,0);
  assert.equal((await db.query('select * from public.sf_buyer_application_history')).rows.length,0);
  await assert.rejects(review(applicationId,3),{code:'42501'});
});
