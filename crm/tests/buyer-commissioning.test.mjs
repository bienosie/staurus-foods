import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {commissionBuyer,migration} from '../scripts/buyer-commissioning-core.mjs';
const ownerId='00000000-0000-4000-8000-000000000001';
const sql=await readFile(new URL('../../supabase/migrations/'+migration+'.sql',import.meta.url),'utf8');
const digest=createHash('sha256').update(sql).digest('hex');
async function fixture(){
  const db=new PGlite();
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;`);
  for(const file of ['../database/001_buyer_crm.sql','../../supabase/migrations/20261119063327_add_shea_butter.sql','../../supabase/migrations/20261209070000_supplier_desk.sql','../../supabase/migrations/20261209165051_supplier_applications.sql','../../supabase/migrations/20261210080000_buyer_requirements.sql'])await db.exec(await readFile(new URL(file,import.meta.url),'utf8'));
  await db.query('insert into auth.users values($1)',[ownerId]);
  await db.query("insert into sf_private.staff values($1,'admin',true)",[ownerId]);
  await db.exec('create table sf_private.build_migrations(name text primary key,sha256 text not null,applied_at timestamptz not null default now())');
  const client={query:async(text,params)=>params?db.query(text,params):(await db.exec(text)).at(-1)};
  return {db,client};
}
test('commissioning commits only schema and ledger; rerun is idempotent; all synthetic data and owner changes roll back',async()=>{
  const {db,client}=await fixture();try{
    const options={sql,digest,ownerId,label:'ISOLATED'};
    const first=await commissionBuyer(client,options);
    assert.equal(first.already_applied,false);assert.equal(first.synthetic_rehearsal_rolled_back,true);
    const second=await commissionBuyer(client,options);assert.equal(second.already_applied,true);
    for(const table of ['sf_buyer_applications','sf_buyer_application_history','sf_organisations','sf_contacts','sf_enquiries','sf_activities','sf_quotes','sf_samples'])assert.equal((await db.query('select count(*)::int n from public.'+table)).rows[0].n,0);
    assert.deepEqual((await db.query('select role,active from sf_private.staff')).rows,[{role:'admin',active:true}]);
    assert.equal((await db.query('select count(*)::int n from sf_private.build_migrations')).rows[0].n,1);
    await assert.rejects(commissionBuyer(client,{...options,digest:'wrong-checksum'}));
    assert.equal((await db.query('select sha256 from sf_private.build_migrations')).rows[0].sha256,digest);
  }finally{await db.close();}
});
test('a privilege regression aborts the entire schema installation before commit',async()=>{
  const {db,client}=await fixture();try{
    const unsafe=sql.replace('commit;','grant select on public.sf_buyer_applications to anon;\ncommit;');
    await assert.rejects(commissionBuyer(client,{sql:unsafe,digest,ownerId,label:'ISOLATED'}));
    assert.equal((await db.query("select to_regclass('public.sf_buyer_applications')::text name")).rows[0].name,null);
    assert.equal((await db.query('select count(*)::int n from sf_private.build_migrations')).rows[0].n,0);
    assert.deepEqual((await db.query('select role,active from sf_private.staff')).rows,[{role:'admin',active:true}]);
  }finally{await db.close();}
});
