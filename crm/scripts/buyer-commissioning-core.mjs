// One atomic migration, with all synthetic operations rolled back before commit.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
export const migration='20261210140000_buyer_applications';
export async function commissionBuyer(client,{sql,digest,ownerId,label}) {
  const counts="select (select count(*) from public.sf_organisations)::int organisations,(select count(*) from public.sf_contacts)::int contacts,(select count(*) from public.sf_enquiries)::int enquiries,(select count(*) from public.sf_suppliers)::int suppliers,(select count(*) from public.sf_supplier_applications)::int supplier_applications,(select count(*) from public.sf_buyer_applications)::int buyer_applications,(select count(*) from public.sf_buyer_application_history)::int history,(select count(*) from public.sf_quotes)::int quotes,(select count(*) from public.sf_samples)::int samples";
  async function denied(query,params,code='42501') {
    await client.query('savepoint denied_check');let observed;
    try {await client.query(query,params);}catch(error){observed=error.code;}
    await client.query('rollback to savepoint denied_check');
    assert.equal(observed,code);
  }
  await client.query('begin isolation level repeatable read');
  let alreadyApplied=false;
  try {
    await client.query("set local lock_timeout='10s'");
    await client.query('select pg_advisory_xact_lock(20261209,70000)');
    const owner=(await client.query('select role,active from sf_private.staff where user_id=$1',[ownerId])).rows;
    assert.deepEqual(owner,[{role:'admin',active:true}]);
    // This ledger is established by earlier commissioned migrations.
    const old=(await client.query('select sha256 from sf_private.build_migrations where name=$1',[migration])).rows;
    if(old.length){assert.equal(old[0].sha256,digest);alreadyApplied=true;}
    else {
      for(const table of ['sf_buyer_applications','sf_buyer_application_history'])assert.equal((await client.query('select to_regclass($1)::text name',['public.'+table])).rows[0].name,null);
      await client.query(sql.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,''));
      await client.query('insert into sf_private.build_migrations(name,sha256) values($1,$2)',[migration,digest]);
    }
    for(const table of ['sf_buyer_applications','sf_buyer_application_history']) {
      const result=(await client.query("select relrowsecurity,has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') anon_access,has_table_privilege('service_role',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') service_access,has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE') staff_write from pg_class where oid=$1::regclass",['public.'+table])).rows[0];
      assert.deepEqual(result,{relrowsecurity:true,anon_access:false,service_access:false,staff_write:false});
    }
    const initial=(await client.query(counts)).rows[0];
    await client.query('savepoint synthetic_rehearsal');
    const request=randomUUID(),payload={name:'SYNTHETIC ROLLED BACK CONTACT',company:'SYNTHETIC BUYER CLAIM '+label,email:'commissioning@example.invalid',destination:'Test destination',commodity:'Dried hibiscus flowers',quantity:'1 test unit',type:'Product quotation',requirements:'TEST ONLY: no contact or trade',privacy_confirmation:'Accepted',privacy_version:'2026-12-10',source:'buyer-website',utm:{utm_source:'synthetic-commissioning'}};
    const submit='select public.sf_submit_buyer_application($1,$2) id';
    await client.query('set local role service_role');
    assert.equal((await client.query(submit,[request,payload])).rows[0].id,request);
    assert.equal((await client.query(submit,[request,payload])).rows[0].id,request);
    await denied(submit,[request,{...payload,quantity:'Changed'}],'PT409');
    await denied('select * from public.sf_buyer_applications');
    await client.query('reset role');
    assert.deepEqual((await client.query(counts)).rows[0],{...initial,buyer_applications:initial.buyer_applications+1,history:initial.history+1});
    const app=(await client.query('select id,payload,status,enquiry_id from public.sf_buyer_applications where request_id=$1',[request])).rows[0];
    assert.deepEqual(app.payload,payload);assert.equal(app.status,'submitted');assert.equal(app.enquiry_id,null);
    await client.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",[JSON.stringify({role:'authenticated',sub:ownerId}),ownerId]);
    await client.query('set local role authenticated');
    const review='select public.sf_review_buyer_application($1,$2,$3,$4,$5,$6)';
    const reviewParams=[app.id,1,'contacting','TEST ONLY: synthetic contact and identity review','Confirm written specification','2027-01-10T12:00:00Z'];
    await client.query(review,reviewParams);
    await denied(review,reviewParams,'PT409');
    const convert='select public.sf_convert_buyer_application($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) id';
    const convertParams=[app.id,2,null,'SYNTHETIC CHECKED BUYER '+randomUUID(),'Test company country',null,true,'TEST ONLY: simulated identity and contact checks','Obtain specification','2027-01-12T12:00:00Z'];
    const enquiry=(await client.query(convert,convertParams)).rows[0].id;
    await denied(convert,convertParams,'PT409');
    const linked=(await client.query('select e.status,o.verification_status,e.source from public.sf_enquiries e join public.sf_contacts c on c.id=e.contact_id join public.sf_organisations o on o.id=c.organisation_id where e.id=$1',[enquiry])).rows[0];
    assert.deepEqual(linked,{status:'new',verification_status:'unverified',source:'buyer-website'});
    const history=(await client.query('select snapshot from public.sf_buyer_application_history where application_id=$1 order by version',[app.id])).rows;
    assert.deepEqual(history.map(r=>r.snapshot.status),['submitted','contacting','converted']);
    for(const row of history)assert.deepEqual(row.snapshot.payload,payload);
    await denied('delete from public.sf_buyer_application_history');
    await client.query('reset role');
    await client.query("update sf_private.staff set role='viewer' where user_id=$1",[ownerId]);
    await client.query('set local role authenticated');
    assert.equal((await client.query('select id from public.sf_buyer_applications where id=$1',[app.id])).rows.length,1);
    await denied(review,reviewParams);await denied(convert,convertParams);await denied(submit,[randomUUID(),payload]);
    await client.query('reset role');
    await client.query('update sf_private.staff set active=false where user_id=$1',[ownerId]);
    await client.query('set local role authenticated');
    assert.equal((await client.query('select id from public.sf_buyer_applications')).rows.length,0);
    await denied(review,reviewParams);
    await client.query('reset role');
    await client.query('set local role anon');
    await denied('select * from public.sf_buyer_applications');await denied(submit,[randomUUID(),payload]);
    await client.query('reset role');
    await client.query('rollback to savepoint synthetic_rehearsal');
    assert.deepEqual((await client.query(counts)).rows[0],initial);
    assert.deepEqual((await client.query('select role,active from sf_private.staff where user_id=$1',[ownerId])).rows,owner);
    await client.query('commit');
    return {migration,already_applied:alreadyApplied,rls_and_grants_verified:true,intake_creates_only_claim:true,exact_retry_and_changed_replay:true,explicit_review_and_conversion:true,original_claim_and_history_preserved:true,viewer_disabled_and_anonymous_denied:true,synthetic_rehearsal_rolled_back:true,owner_admin_preserved:true,transaction_operational_counts_unchanged:true,public_intake_enabled:false,actual_auth_session_tested:false};
  }catch(error){await client.query('rollback');throw error;}
}
