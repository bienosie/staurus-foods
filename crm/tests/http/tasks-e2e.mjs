import assert from 'node:assert/strict';import {createHmac,randomUUID} from 'node:crypto';import {connectTestDatabase,users} from './prepare.mjs';
const db=await connectTestDatabase();const original=(await db.query('select role,active from sf_private.staff where user_id=$1',[users.editor])).rows[0];
const token=sub=>{const p=[{alg:'HS256',typ:'JWT'},{role:'authenticated',sub,exp:Math.floor(Date.now()/1000)+300}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');return p+'.'+createHmac('sha256','staurus-foods-ci-only-signing-key-0000000000000000').update(p).digest('base64url');};
async function call(path,who,body){const r=await fetch('http://127.0.0.1:33000'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token(who),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,body:r.status===204?null:await r.json()};}
try{
 await db.query("update sf_private.staff set role='admin',active=true where user_id=$1",[users.editor]);
 const directory=await call('/rpc/sf_task_colleagues',users.editor,{});assert.equal(directory.status,200);assert.equal(directory.body.some(x=>x.user_id===users.viewer),false);
 const payload={p_request_id:randomUUID(),p_subject_type:'general',p_subject_id:null,p_title:'SYNTHETIC HTTP QUARTERLY REVIEW',p_assignee:users.editor,p_due_on:'2027-03-10',p_repeat:3,p_note:'TEST ONLY: no real review or external contact'};
 assert.equal((await call('/rpc/sf_create_staff_task',users.viewer,payload)).status,403);
 const created=await call('/rpc/sf_create_staff_task',users.editor,payload);assert.equal(created.status,200);assert.equal((await call('/rpc/sf_create_staff_task',users.editor,payload)).body,created.body);
 assert.equal((await call('/rpc/sf_create_staff_task',users.editor,{...payload,p_title:'Changed'})).status,409);
 const progress={p_id:created.body,p_version:1,p_status:'completed',p_note:'SYNTHETIC completed review'};assert.equal((await call('/rpc/sf_progress_staff_task',users.viewer,progress)).status,403);assert.equal((await call('/rpc/sf_progress_staff_task',users.editor,progress)).status,204);assert.equal((await call('/rpc/sf_progress_staff_task',users.editor,progress)).status,409);
 const row=await call('/sf_staff_tasks?id=eq.'+created.body,users.viewer);assert.equal(row.status,200);assert.equal(row.body[0].status,'open');assert.equal(row.body[0].version,2);assert.ok(row.body[0].last_completed_at);
 assert.deepEqual((await call('/sf_staff_tasks?select=id',users.outsider)).body,[]);
 assert.equal((await call('/sf_staff_task_history?task_id=eq.'+created.body,users.viewer)).body.length,2);
 console.log(JSON.stringify({scope:'disposable real PostgreSQL/PostgREST task delegation',passed:true,admin_assignment_only:true,viewer_denied:true,outsider_no_records:true,retry_and_stale_conflict:true,quarterly_completion_and_history:true,external_notifications:false}));
}finally{await db.query('update sf_private.staff set role=$2,active=$3 where user_id=$1',[users.editor,original.role,original.active]);await db.end();}
