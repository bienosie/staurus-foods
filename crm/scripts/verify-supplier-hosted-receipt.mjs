// Read-only verification of one explicitly labelled hosted relay fixture.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';
const env=process.env,project='fpseihhfrkhpbmpahqgm';
let db,stage="target-guard";
try {
  assert.equal(env.GITHUB_REPOSITORY,'bienosie/staurus-foods');
  assert.equal(env.GITHUB_REF,'refs/heads/feature/phase-2-buyer-crm');
  assert.equal(env.FOODS_REPOSITORY_PUBLIC,'true');
  assert.equal(env.FOODS_HOSTED_RELAY_APPROVED,'true');
  assert.match(env.GITHUB_RUN_ID,/^\d+$/);assert.match(env.GITHUB_RUN_ATTEMPT,/^\d+$/);
  assert.ok(env.FOODS_BACKUP_DATABASE_PASSWORD);
  if(env.FOODS_OWNER_PREPARE_RUN)assert.match(env.FOODS_OWNER_PREPARE_RUN,/^\d+$/);
  const campaign='supplier-receipt-'+(env.FOODS_OWNER_PREPARE_RUN||env.GITHUB_RUN_ID)+'-'+(env.FOODS_OWNER_PREPARE_RUN?'1':env.GITHUB_RUN_ATTEMPT);
  const company='TEST ONLY - Foods hosted relay '+campaign;
  db=new pg.Client({host:'aws-1-eu-west-2.pooler.supabase.com',port:5432,user:'postgres.'+project,database:'postgres',
    password:env.FOODS_BACKUP_DATABASE_PASSWORD,ssl:{ca:await readFile(new URL('../config/supabase-root.crt',import.meta.url),'utf8'),rejectUnauthorized:true},
    application_name:'foods-hosted-receipt-read-only',connectionTimeoutMillis:15000,statement_timeout:15000,query_timeout:20000,
    options:'-c default_transaction_read_only=on'});
  stage="connect";await db.connect();
  stage="read-only-transaction";await db.query("begin read only");
  assert.equal((await db.query('show transaction_read_only')).rows[0].transaction_read_only,'on');
  stage="owner-access";
  const owner=(await db.query("select s.role,s.active from sf_private.staff s join auth.users u on u.id=s.user_id where u.id='82a74183-fa77-40c3-ac02-145ce8859a57' and lower(u.email)='info@staurusfoods.com'")).rows;
  assert.deepEqual(owner,[{role:'admin',active:true}]);
  stage="baseline-read";
  const counts=(await db.query('select (select count(*)::int from public.sf_suppliers) suppliers,(select count(*)::int from public.sf_enquiries) buyers')).rows[0];
  const rows=(await db.query('select id,request_id,status,version,payload,supplier_id from public.sf_supplier_applications where payload->>\'company\'=$1',[company])).rows;
  const baselinePath=env.FOODS_HOSTED_RECEIPT_PATH+'.baseline';
  if(process.argv.includes('--before')) {
    stage='baseline-fixture';
    if(env.FOODS_PRIOR_RECEIPT_RUN){
      assert.match(env.FOODS_PRIOR_RECEIPT_RUN,/^\d+$/);
      const priorCompany='TEST ONLY - Foods hosted relay supplier-receipt-'+env.FOODS_PRIOR_RECEIPT_RUN+'-1';
      const prior=(await db.query("select id,request_id,status from public.sf_supplier_applications where payload->>'company'=$1",[priorCompany])).rows;
      console.log(JSON.stringify({prior_run:env.FOODS_PRIOR_RECEIPT_RUN,prior_labelled_applications:prior}));
      assert.equal(prior.length,0,'Reconcile a received earlier application before any repeat test');
    }
    assert.equal(rows.length,0,'An existing fixture must be reconciled before another run');
    await writeFile(baselinePath,JSON.stringify({project,source_commit:env.GITHUB_SHA,run_id:env.GITHUB_RUN_ID,counts}),{flag:'wx',mode:0o600});
    console.log(JSON.stringify({fixed_foods_project:true,read_only:true,owner_admin_active:true,existing_run_fixture:false}));
  } else {
    stage='receipt-reconciliation';
    const receipt=JSON.parse(await readFile(env.FOODS_HOSTED_RECEIPT_PATH,'utf8'));
    const baseline=JSON.parse(await readFile(baselinePath,'utf8'));
    assert.equal(baseline.project,project);assert.equal(baseline.run_id,env.GITHUB_RUN_ID);assert.equal(baseline.source_commit,env.GITHUB_SHA);
    assert.equal(receipt.project_ref,project);assert.equal(receipt.run_id,env.GITHUB_RUN_ID);assert.equal(receipt.source_commit,env.GITHUB_SHA);
    assert.equal(receipt.temporary_public_and_private_files_removed,true);
    assert.equal(rows.length,1,'Exactly one labelled application');
    const a=rows[0];assert.equal(a.request_id,receipt.request_id);assert.equal(a.status,'submitted');assert.equal(a.version,1);assert.equal(a.supplier_id,null);
    assert.equal(a.payload.company,company);assert.equal(a.payload.source,'supplier-website');assert.equal(a.payload.contact_permission,'application_follow_up');
    assert.equal(a.payload.privacy_version,'2026-12-09');assert.equal(a.payload.telephone,'+2348000000000');assert.equal(a.payload.email,'');
    assert.equal(a.payload.utm.utm_source,'hosted-relay-commissioning');assert.equal(a.payload.utm.utm_campaign,campaign);
    const history=(await db.query('select version,snapshot->>\'status\' as status from public.sf_supplier_application_history where application_id=$1',[a.id])).rows;
    assert.deepEqual(history,[{version:1,status:'submitted'}]);assert.deepEqual(counts,baseline.counts);
    console.log(JSON.stringify({read_only:true,hosted_application_id:a.id,request_id:a.request_id,one_application_received:true,one_receipt_after_retry:!env.FOODS_OWNER_PREPARE_RUN,
      phone_only_source_permission_preserved:true,one_history_entry:true,unqualified_pending_application:true,
      buyers_and_suppliers_unchanged:true,owner_admin_preserved:true,owner_session_review_tested:false}));
  }
} catch(error){console.error('Foods receipt verification failed at '+stage+': '+(error.code||error.name));process.exitCode=1;}
finally{if(db){try{await db.query('rollback');}finally{await db.end();}}}
