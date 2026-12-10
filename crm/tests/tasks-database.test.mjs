import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const users={admin:'00000000-0000-4000-8000-000000000001',editor:'00000000-0000-4000-8000-000000000002',other:'00000000-0000-4000-8000-000000000003',viewer:'00000000-0000-4000-8000-000000000004',disabled:'00000000-0000-4000-8000-000000000005',outsider:'00000000-0000-4000-8000-000000000006'};
const create='select public.sf_create_staff_task($1,$2,$3,$4,$5,$6,$7,$8) id';
const args=()=>[crypto.randomUUID(),'general',null,'Quarterly necessity review',users.editor,'2027-03-10',3,'Review closed and inactive applications, record continuing need.'];
const assign='select public.sf_assign_staff_task($1,$2,$3,$4,$5,$6,$7)';
const progress='select public.sf_progress_staff_task($1,$2,$3,$4)';
let id,original;
async function identity(name){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[users[name]||'']);await db.exec(`set role ${name==='anon'?'anon':name==='service'?'service_role':'authenticated'}`);}
before(async()=>{
 await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;`);
 for(const f of ['../database/001_buyer_crm.sql','../../supabase/migrations/20261119063327_add_shea_butter.sql','../../supabase/migrations/20261209070000_supplier_desk.sql','../../supabase/migrations/20261209165051_supplier_applications.sql','../../supabase/migrations/20261210080000_buyer_requirements.sql','../../supabase/migrations/20261210140000_buyer_applications.sql','../../supabase/migrations/20261210173503_staff_tasks.sql'])await db.exec(await readFile(new URL(f,import.meta.url),'utf8'));
 for(const [name,uid] of Object.entries(users)){await db.query('insert into auth.users values($1,$2)',[uid,name+'@example.invalid']);if(name!=='outsider')await db.query('insert into sf_private.staff values($1,$2,$3)',[uid,['other','disabled'].includes(name)?'editor':name,name!=='disabled']);}
});after(()=>db.close());
test('staff directory excludes viewers, disabled accounts and outsiders; only Admin creates assignments',async()=>{
 for(const role of ['anon','service','outsider']){await identity(role);await assert.rejects(db.query('select * from public.sf_task_colleagues()'),{code:'42501'});await assert.rejects(db.query(create,args()),{code:'42501'});}
 for(const role of ['viewer','editor']){await identity(role);assert.equal((await db.query('select * from public.sf_task_colleagues()')).rows.length,3);await assert.rejects(db.query(create,args()),{code:'42501'});}
 await identity('admin');original=args();id=(await db.query(create,original)).rows[0].id;assert.equal((await db.query(create,original)).rows[0].id,id);await assert.rejects(db.query(create,[...original.slice(0,3),'Changed',...original.slice(4)]),{code:'PT409'});
 assert.equal((await db.query('select count(*)::int n from public.sf_staff_task_history')).rows[0].n,1);
});
test('invalid assignees, subjects and dates cannot create tasks or grant permissions',async()=>{
 await identity('admin');
 for(const change of [{4:users.viewer},{4:users.disabled},{4:users.outsider},{1:'buyer_application',2:crypto.randomUUID()},{1:'general',2:crypto.randomUUID()},{5:'infinity'},{6:1},{7:''}]){const p=args();for(const [k,v] of Object.entries(change))p[k]=v;await assert.rejects(db.query(create,p),{code:'22023'});}
 assert.equal((await db.query('select count(*)::int n from public.sf_staff_tasks')).rows[0].n,1);
});
test('assignee can progress but another Editor cannot; recurring completion preserves history and next date',async()=>{
 await identity('other');await assert.rejects(db.query(progress,[id,1,'in_progress','Wrong colleague']),{code:'42501'});
 await identity('editor');await db.query(progress,[id,1,'in_progress','Review begun']);await assert.rejects(db.query(progress,[id,1,'completed','Stale']),{code:'PT409'});await assert.rejects(db.query(progress,[id,2,'cancelled','Not authorised']),{code:'42501'});
 await db.query(progress,[id,2,'completed','Reviewed; retain active correspondence and remove unnecessary duplicates through controlled process']);
 const row=(await db.query('select status,version,last_completed_at,due_on::text from public.sf_staff_tasks where id=$1',[id])).rows[0];assert.equal(row.status,'open');assert.equal(row.version,3);assert.ok(row.last_completed_at);assert.equal(row.due_on,(await db.query("select (current_date+interval '3 months')::date::text next_due")).rows[0].next_due);
 assert.equal((await db.query('select count(*)::int n from public.sf_staff_task_history where task_id=$1',[id])).rows[0].n,3);
});
test('reassignment is Admin-only and versioned; old assignee loses update ability; revoked account cannot act',async()=>{
 await identity('editor');await assert.rejects(db.query(assign,[id,3,'Review',users.other,'2027-03-10',3,'Delegated']),{code:'42501'});
 await identity('admin');await db.query(assign,[id,3,'Quarterly review',users.other,'2027-03-10',3,'Delegate to colleague']);await assert.rejects(db.query(assign,[id,3,'Review',users.editor,'2027-03-10',3,'Stale']),{code:'PT409'});
 await identity('editor');await assert.rejects(db.query(progress,[id,4,'completed','Old assignee']),{code:'42501'});
 await db.exec('reset role');await db.query('update sf_private.staff set active=false where user_id=$1',[users.other]);await identity('other');assert.equal((await db.query('select * from public.sf_staff_tasks')).rows.length,0);await assert.rejects(db.query(progress,[id,4,'completed','Revoked']),{code:'42501'});
 await identity('admin');assert.equal((await db.query('select * from public.sf_task_colleagues()')).rows.length,2);await db.query(assign,[id,4,'Quarterly review',users.admin,'2027-03-10',3,'Reclaim after revocation']);
 assert.equal((await db.query(create,original)).rows[0].id,id,'Exact creation retry stays idempotent after reassignment');
});
test('direct writes and history forgery are denied; linked task validates a real subject; one-off closure is final',async()=>{
 for(const role of ['admin','editor','viewer','anon','service','outsider']){await identity(role);for(const table of ['sf_staff_tasks','sf_staff_task_history'])await assert.rejects(db.exec('delete from public.'+table),{code:'42501'});}
 await identity('service');await assert.rejects(db.query('select * from public.sf_staff_tasks'),{code:'42501'});
 await db.exec('reset role');const app=(await db.query("insert into public.sf_buyer_applications(request_id,payload) values($1,'{}') returning id",[crypto.randomUUID()])).rows[0].id;
 await identity('admin');const p=args();p[1]='buyer_application';p[2]=app;p[4]=users.admin;p[6]=0;const linked=(await db.query(create,p)).rows[0].id;await db.query(progress,[linked,1,'completed','Follow-up recorded']);assert.equal((await db.query('select status from public.sf_staff_tasks where id=$1',[linked])).rows[0].status,'completed');await assert.rejects(db.query(progress,[linked,2,'open','Reopen']),{code:'PT409'});
 assert.equal((await db.query('select count(*)::int n from public.sf_enquiries')).rows[0].n,0);
});
