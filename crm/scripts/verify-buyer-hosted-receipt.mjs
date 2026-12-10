// Reconcile and close only the bounded synthetic test. Never convert a prospect.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';
const env=process.env,project='fpseihhfrkhpbmpahqgm',owner='82a74183-fa77-40c3-ac02-145ce8859a57';
let db,stage='scope';
try{
 assert.equal(env.GITHUB_REPOSITORY,'bienosie/staurus-foods');assert.equal(env.GITHUB_REF,'refs/heads/feature/phase-2-buyer-crm');
 assert.equal(env.FOODS_REPOSITORY_PUBLIC,'true');assert.equal(env.FOODS_BUYER_HOSTED_TEST,'true');
 assert.match(env.GITHUB_SHA,/^[0-9a-f]{40}$/);assert.match(env.GITHUB_RUN_ID,/^\d+$/);assert.match(env.GITHUB_RUN_ATTEMPT,/^\d+$/);
 assert.ok(env.FOODS_BACKUP_DATABASE_PASSWORD);assert.ok(env.FOODS_HOSTED_RECEIPT_PATH);
 const campaign='buyer-receipt-'+env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT,company='TEST ONLY - Foods '+campaign;
 db=new pg.Client({host:'aws-1-eu-west-2.pooler.supabase.com',port:5432,user:'postgres.'+project,database:'postgres',password:env.FOODS_BACKUP_DATABASE_PASSWORD,
  ssl:{ca:await readFile(new URL('../config/supabase-root.crt',import.meta.url),'utf8'),rejectUnauthorized:true},application_name:'foods-synthetic-buyer-reconciliation',
  connectionTimeoutMillis:15000,statement_timeout:15000,query_timeout:20000});
 stage='connect';await db.connect();const before=process.argv.includes('--before');await db.query(before?'begin read only':'begin isolation level repeatable read');
 const ownerRows=()=>db.query("select s.role,s.active from sf_private.staff s join auth.users u on u.id=s.user_id where u.id=$1 and lower(u.email)='info@staurusfoods.com'",[owner]);
 assert.deepEqual((await ownerRows()).rows,[{role:'admin',active:true}]);
 const countSql='select (select count(*)::int from public.sf_suppliers) suppliers,(select count(*)::int from public.sf_enquiries) enquiries,(select count(*)::int from public.sf_organisations) organisations,(select count(*)::int from public.sf_contacts) contacts';
 const counts=(await db.query(countSql)).rows[0];
 const rows=(await db.query("select id,request_id,status,version,payload,enquiry_id from public.sf_buyer_applications where payload->>'company'=$1",[company])).rows;
 if(before){
  stage='baseline';assert.equal(rows.length,0,'Existing fixture needs reconciliation');
  if(env.FOODS_PRIOR_BUYER_RUN){
   assert.match(env.FOODS_PRIOR_BUYER_RUN,/^\d+$/);
   const previous=(await db.query("select id,request_id,status from public.sf_buyer_applications where payload->>'company'=$1",['TEST ONLY - Foods buyer-receipt-'+env.FOODS_PRIOR_BUYER_RUN+'-1'])).rows;
   console.log(JSON.stringify({previous_run:env.FOODS_PRIOR_BUYER_RUN,previous_synthetic_receipts:previous}));assert.equal(previous.length,0,'Reconcile previous receipt before another attempt');
  }
  await writeFile(env.FOODS_HOSTED_RECEIPT_PATH+'.baseline',JSON.stringify({project,source_commit:env.GITHUB_SHA,run_id:env.GITHUB_RUN_ID,counts}),{flag:'wx',mode:0o600});
  await db.query('commit');console.log(JSON.stringify({baseline_read_only:true,owner_admin_active:true,prior_fixture_absent:true}));
 }else{
  stage='receipt';const receipt=JSON.parse(await readFile(env.FOODS_HOSTED_RECEIPT_PATH,'utf8')),baseline=JSON.parse(await readFile(env.FOODS_HOSTED_RECEIPT_PATH+'.baseline','utf8'));
  for(const item of [receipt,baseline]){assert.equal(item.source_commit,env.GITHUB_SHA);assert.equal(item.run_id,env.GITHUB_RUN_ID);}
  assert.equal(receipt.project_ref,project);assert.equal(baseline.project,project);assert.equal(receipt.temporary_files_removed,true);
  assert.equal(receipt.hosted_receipt,true);assert.equal(receipt.exact_retry_same_receipt,true);assert.equal(receipt.changed_replay_denied,true);
  assert.equal(rows.length,1);const a=rows[0];assert.equal(a.request_id,receipt.request_id);assert.equal(a.status,'submitted');assert.equal(a.version,1);assert.equal(a.enquiry_id,null);
  assert.equal(a.payload.company,company);assert.equal(a.payload.email,'buyer@example.invalid');assert.equal(a.payload.source,'buyer-website');assert.equal(a.payload.privacy_version,'2026-12-10');
  assert.equal(a.payload.privacy_confirmation,'Accepted');assert.equal(a.payload.quantity,'TEST ONLY - no purchase');assert.equal(a.payload.utm.utm_source,'hosted-buyer-commissioning');assert.equal(a.payload.utm.utm_campaign,campaign);
  assert.deepEqual(counts,baseline.counts);
  assert.deepEqual((await db.query("select version,snapshot->>'status' status from public.sf_buyer_application_history where application_id=$1 order by version",[a.id])).rows,[{version:1,status:'submitted'}]);
  stage='close-synthetic';
  await db.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",[JSON.stringify({role:'authenticated',sub:owner}),owner]);
  await db.query('set local role authenticated');
  await db.query('select public.sf_review_buyer_application($1,$2,$3,$4,$5,current_timestamp)',[a.id,1,'closed','AUTOMATED COMMISSIONING ONLY: hosted receipt, exact retry and changed replay checked. Synthetic data, no buyer identity verified. Run '+env.GITHUB_RUN_ID,'No commercial follow-up. Retain the test audit for the quarterly review.']);
  await db.query('reset role');
  assert.deepEqual((await db.query('select status,version,enquiry_id from public.sf_buyer_applications where id=$1',[a.id])).rows,[{status:'closed',version:2,enquiry_id:null}]);
  assert.deepEqual((await db.query("select version,snapshot->>'status' status from public.sf_buyer_application_history where application_id=$1 order by version",[a.id])).rows,[{version:1,status:'submitted'},{version:2,status:'closed'}]);
  assert.deepEqual((await ownerRows()).rows,[{role:'admin',active:true}]);assert.deepEqual((await db.query(countSql)).rows[0],counts);
  await db.query('commit');
  const result={...receipt,application_id:a.id,database_receipt_verified:true,one_application_after_retry:true,original_claim_and_attribution_preserved:true,
   synthetic_application_closed:true,history_entries:2,commercial_records_unchanged:true,owner_admin_preserved:true};
  await writeFile(env.FOODS_HOSTED_RECEIPT_PATH+'.verified',JSON.stringify(result),{flag:'wx',mode:0o600});console.log(JSON.stringify(result));
 }
}catch(error){console.error('Buyer receipt reconciliation stopped at '+stage+': '+(error.code||error.name));process.exitCode=1;}
finally{if(db){try{await db.query('rollback');}finally{await db.end();}}}
