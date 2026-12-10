import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const users={editor:'00000000-0000-4000-8000-000000000001',viewer:'00000000-0000-4000-8000-000000000002',outsider:'00000000-0000-4000-8000-000000000003'};
async function identity(role) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[users[role]||'',role==='service'?'service_role':'authenticated']);
  await db.exec(`set role ${role==='service'?'service_role':role==='anon'?'anon':'authenticated'}`);
}
let enquiry;
const details={intended_use:'Tea blending',quantity:'2.5',quantity_unit:'tonne',frequency:'monthly',destination_country:'United Kingdom',mandatory_specification:'Moisture <= 12%: synthetic buyer claim, not a regulatory limit',preferences:'Whole flower preferred'};
async function save(changes={}) {
  const q=(await db.query('select version from sf_enquiries where id=$1',[enquiry])).rows[0];
  const r=(await db.query('select version from sf_buyer_requirements where enquiry_id=$1',[enquiry])).rows[0];
  const v={qv:q?.version||1,version:r?.version||0,details,source:'SYNTHETIC buyer call',date:'2026-12-09',action:'Test reviewer: obtain port and specification',due:'2027-01-10',...changes};
  return db.query('select sf_save_buyer_requirement($1,$2,$3,$4,$5,$6,$7,$8) id',[enquiry,v.qv,v.version,v.details,v.source,v.date,v.action,v.due]);
}
before(async()=>{
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;`);
  for(const path of ['../database/001_buyer_crm.sql','../../supabase/migrations/20261119063327_add_shea_butter.sql','../../supabase/migrations/20261209070000_supplier_desk.sql','../../supabase/migrations/20261209165051_supplier_applications.sql','../../supabase/migrations/20261210080000_buyer_requirements.sql'])await db.exec(await readFile(new URL(path,import.meta.url),'utf8'));
  for(const [role,id] of Object.entries(users)){await db.query('insert into auth.users values($1)',[id]);if(role!=='outsider')await db.query('insert into sf_private.staff values($1,$2,true)',[id,role]);}
  await identity('editor');
  enquiry=(await db.query('select sf_create_enquiry($1,$2) id',[crypto.randomUUID(),{name:'Synthetic contact',company:'TEST REQUIREMENTS ONLY',email:'requirements@example.invalid',commodity:'Dried hibiscus flowers',quantity:'Not yet confirmed',requirements:'Original vague enquiry',destination:'To confirm',privacy_confirmation:'Accepted'}])).rows[0].id;
});
after(()=>db.close());
test('incomplete demand preserves original intake, units, mandatory versus preference and follow-up',async()=>{
  await save();
  const r=(await db.query('select * from sf_buyer_requirements')).rows[0];
  assert.deepEqual(r.details,details);assert.equal(r.version,1);assert.equal(r.recorded_by,users.editor);
  const q=(await db.query('select * from sf_enquiries where id=$1',[enquiry])).rows[0];
  assert.equal(q.specification,'Original vague enquiry');assert.equal(q.quantity,'Not yet confirmed');assert.equal(q.status,'new');assert.equal(q.version,2);
  assert.equal(new Date(q.next_action_at).toISOString(),'2027-01-10T00:00:00.000Z');
  assert.equal((await db.query('select snapshot from sf_buyer_requirement_history')).rows[0].snapshot.details.quantity,'2.5');
});
test('stale demand or pipeline edits cannot overwrite requirement or follow-up',async()=>{
  await save({details:{...details,quantity:'3'}});
  await assert.rejects(save({version:1}),{code:'PT409'});
  await assert.rejects(save({qv:1}),{code:'PT409'});
  assert.equal((await db.query('select count(*)::int n from sf_buyer_requirement_history')).rows[0].n,2);
  assert.equal((await db.query('select details from sf_buyer_requirements')).rows[0].details.quantity,'3');
});
test('invalid quantities, dates, fabricated fields and missing accountability reject atomically',async()=>{
  for(const change of [
    {details:{quantity:'2'}},{details:{quantity_unit:'tonne'}},{details:{quantity:'0',quantity_unit:'kg'}},
    {details:{quantity:'NaN',quantity_unit:'kg'}},{details:{quantity:'2',quantity_unit:'container'}},
    {details:{frequency:'sometimes'}},{details:{grade:null}},{details:{verified:true}},
    {details:{delivery_from:'2027-02-01',delivery_to:'2027-01-01'}},{details:{delivery_to:'2027-02-30'}},
    {source:''},{date:'2999-01-01'},{date:'infinity'},{due:'infinity'},{action:''},
  ])await assert.rejects(save(change),{code:'22023'});
  assert.equal((await db.query('select count(*)::int n from sf_buyer_requirement_history')).rows[0].n,2);
});
test('viewer and nonmember writes denied, history immutable and revocation denies reads',async()=>{
  for(const role of ['viewer','outsider','anon','service']) {
    await identity(role);
    await assert.rejects(db.query('select sf_save_buyer_requirement($1,1,0,$2,$3,$4,$5,$6)',[enquiry,{},'Test','2026-12-09','Test','2027-01-10']),{code:'42501'});
    for(const table of ['sf_buyer_requirements','sf_buyer_requirement_history']) {
      await assert.rejects(db.exec(`delete from public.${table}`),{code:'42501'});
      if(['anon','service'].includes(role))await assert.rejects(db.exec(`select * from public.${table}`),{code:'42501'});
      else assert.equal((await db.query(`select * from public.${table}`)).rows.length,role==='viewer'?(table.endsWith('history')?2:1):0);
    }
  }
  await db.exec('reset role');await db.query('update sf_private.staff set active=false where user_id=$1',[users.editor]);await identity('editor');
  assert.equal((await db.query('select * from sf_buyer_requirements')).rows.length,0);
  await assert.rejects(save(),{code:'42501'});
});
