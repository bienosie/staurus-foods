import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
export const migration='20261210173503_staff_tasks';
export const reviewRequest='50b55077-2d45-4dba-80b2-66a5d82f50ab';
export async function commissionTasks(client,{sql,digest,ownerId}){
 const counts="select (select count(*) from public.sf_enquiries)::int enquiries,(select count(*) from public.sf_supplier_applications)::int supplier_applications,(select count(*) from public.sf_buyer_applications)::int buyer_applications";
 async function denied(query,params,code='42501'){await client.query('savepoint denied_check');let got;try{await client.query(query,params);}catch(e){got=e.code;}await client.query('rollback to savepoint denied_check');assert.equal(got,code);}
 await client.query('begin isolation level repeatable read');let already=false;
 try{
  await client.query("set local lock_timeout='10s'");await client.query('select pg_advisory_xact_lock(20261209,70000)');
  assert.deepEqual((await client.query('select role,active from sf_private.staff where user_id=$1',[ownerId])).rows,[{role:'admin',active:true}]);
  const old=(await client.query('select sha256 from sf_private.build_migrations where name=$1',[migration])).rows;
  if(old.length){assert.equal(old[0].sha256,digest);already=true;}else{
   for(const name of ['sf_staff_tasks','sf_staff_task_history'])assert.equal((await client.query('select to_regclass($1)::text name',['public.'+name])).rows[0].name,null);
   await client.query(sql.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,''));await client.query('insert into sf_private.build_migrations(name,sha256) values($1,$2)',[migration,digest]);
  }
  for(const name of ['sf_staff_tasks','sf_staff_task_history'])assert.deepEqual((await client.query("select relrowsecurity,has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') anon_access,has_table_privilege('service_role',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') service_access,has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE') staff_write from pg_class where oid=$1::regclass",['public.'+name])).rows[0],{relrowsecurity:true,anon_access:false,service_access:false,staff_write:false});
  const before=(await client.query(counts)).rows[0];
  const taskCount=(await client.query('select count(*)::int n from public.sf_staff_tasks')).rows[0].n;
  const create='select public.sf_create_staff_task($1,$2,$3,$4,$5,$6,$7,$8) id';const progress='select public.sf_progress_staff_task($1,$2,$3,$4)';
  const claims=async()=>{await client.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",[JSON.stringify({role:'authenticated',sub:ownerId}),ownerId]);await client.query('set local role authenticated');};
  await client.query('savepoint synthetic_rehearsal');await claims();
  assert.equal((await client.query('select * from public.sf_task_colleagues() where is_me')).rows.length,1);
  const p=[randomUUID(),'general',null,'SYNTHETIC ROLLED BACK REVIEW',ownerId,'2027-03-10',3,'TEST ONLY'];const id=(await client.query(create,p)).rows[0].id;assert.equal((await client.query(create,p)).rows[0].id,id);
  await denied(create,[...p.slice(0,3),'Changed',...p.slice(4)],'PT409');
  await client.query(progress,[id,1,'completed','SYNTHETIC review completed']);
  const row=(await client.query('select status,version,last_completed_at,due_on::text from public.sf_staff_tasks where id=$1',[id])).rows[0];assert.equal(row.status,'open');assert.equal(row.version,2);assert.ok(row.last_completed_at);assert.equal(row.due_on,(await client.query("select (current_date+interval '3 months')::date::text next_due")).rows[0].next_due);
  await denied(progress,[id,1,'completed','Duplicate'],'PT409');await denied('delete from public.sf_staff_task_history');
  await client.query('reset role');await client.query("update sf_private.staff set role='viewer' where user_id=$1",[ownerId]);await client.query('set local role authenticated');await denied(progress,[id,2,'completed','Denied']);await denied(create,p);
  await client.query('reset role');await client.query('update sf_private.staff set active=false where user_id=$1',[ownerId]);await client.query('set local role authenticated');assert.equal((await client.query('select * from public.sf_staff_tasks')).rows.length,0);
  await client.query('reset role');await client.query('set local role anon');await denied('select * from public.sf_staff_tasks');await denied('select * from public.sf_task_colleagues()');await client.query('reset role');
  await client.query('rollback to savepoint synthetic_rehearsal');
  assert.equal((await client.query('select count(*)::int n from public.sf_staff_tasks')).rows[0].n,taskCount);
  assert.deepEqual((await client.query('select role,active from sf_private.staff where user_id=$1',[ownerId])).rows,[{role:'admin',active:true}]);
  // The one deliberate operational task is authorised by Stephen, separate from the rolled-back test.
  await claims();const review=(await client.query(create,[reviewRequest,'general',null,'Review closed and inactive buyer and supplier applications',ownerId,'2027-03-10',3,'Stephen owns oversight. Review continuing necessity every three months; delegate to an authorised colleague when needed. Record the outcome. No automatic deletion or external notification.'])).rows[0].id;await client.query('reset role');
  assert.deepEqual((await client.query(counts)).rows[0],before);await client.query('commit');
  return {migration,already_applied:already,rls_and_grants_verified:true,quarterly_rescheduling_verified:true,synthetic_rehearsal_rolled_back:true,owner_admin_preserved:true,operational_counterparty_counts_unchanged:true,quarterly_review_task_id:review,initial_review_due:'2027-03-10',public_intake_enabled:false,external_notifications_sent:false};
 }catch(error){await client.query('rollback');throw error;}
}
