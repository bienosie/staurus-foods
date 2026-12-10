// Synthetic CI only: real PHP/cURL -> locally trusted TLS bridge -> PostgREST -> PostgreSQL.
// The bridge simulates Supabase's secret-key gateway. No managed-project key or data is used.
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {mkdtemp,readFile,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import {connectTestDatabase,users} from './prepare.mjs';
const host='fpseihhfrkhpbmpahqgm.supabase.co',api='http://127.0.0.1:33000';
assert.equal(process.env.GITHUB_ACTIONS,'true','Runs only on disposable CI');
assert.equal((await lookup(host)).address,'127.0.0.1','Managed hostname must resolve to loopback before any test');
const db=await connectTestDatabase();
const dir=await mkdtemp(join(tmpdir(),'foods-relay-e2e-'));
const gatewayKey='sb_secret_SYNTHETIC_RELAY_ONLY';
function token(role,sub=users.editor){
  const parts=[{alg:'HS256',typ:'JWT'},{role,sub,exp:Math.floor(Date.now()/1000)+600}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url'));
  return parts.join('.')+'.'+createHmac('sha256','staurus-foods-ci-only-signing-key-0000000000000000').update(parts.join('.')).digest('base64url');
}
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sockets=new Set();
let child,proxy,tls,log,handle,calls=0,dropNextResponse=false,bridgeError=null,originalActive;
async function stopPhp(){if(child){const proc=child;child=null;if(proc.exitCode===null&&proc.signalCode===null)await new Promise(resolve=>{proc.once('exit',resolve);proc.kill();});}}
async function startPhp(trusted){
  await stopPhp();
  const reserve=http.createServer();const port=await listen(reserve);await new Promise(resolve=>reserve.close(resolve));
  child=spawn('php',['-d',`curl.cainfo=${join(dir,trusted?'cert.pem':'untrusted.pem')}`,'-d','display_errors=0','-S',`127.0.0.1:${port}`,'-t',join(dir,'web')],{
    env:{...process.env,SF_SUPPLIER_INTAKE_ENABLED:'true',SF_CRM_URL:'https://'+host,SF_CRM_SECRET_KEY:gatewayKey,SF_SUPPLIER_RATE_DIR:join(dir,'private'),https_proxy:`http://127.0.0.1:${proxy.address().port}`,HTTPS_PROXY:`http://127.0.0.1:${proxy.address().port}`,http_proxy:'',HTTP_PROXY:'',ALL_PROXY:'',all_proxy:'',NO_PROXY:'',no_proxy:''},stdio:['ignore',log,log]
  });
  const origin=`http://127.0.0.1:${port}`;
  for(let i=0;i<50;i++){try{if((await fetch(origin+'/supplier.php')).status===405)return origin;}catch{}await pause(100);}
  throw Error('Local PHP failed to start');
}
async function post(origin,body,requestOrigin='https://staurusfoods.com'){
  const response=await fetch(origin+'/supplier.php',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:requestOrigin},body:new URLSearchParams(body).toString(),signal:AbortSignal.timeout(15000)});
  return {status:response.status,body:await response.json()};
}
async function rest(path,role,body){
  const response=await fetch(api+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token(role==='service'?'service_role':'authenticated',role==='viewer'?users.viewer:users.editor),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,body:response.status===204?null:await response.json()};
}
try {
  await mkdir(join(dir,'web'));await mkdir(join(dir,'private'));
  await copyFile(new URL('../../../site/api/supplier.php',import.meta.url),join(dir,'web','supplier.php'));
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem'),'-subj','/CN='+host,'-addext','subjectAltName=DNS:'+host,'-days','1'],{stdio:'ignore'});
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'untrusted.key'),'-out',join(dir,'untrusted.pem'),'-subj','/CN=untrusted.invalid','-days','1'],{stdio:'ignore'});
  const {open}=await import('node:fs/promises');handle=await open(join(dir,'php.log'),'w');log=handle.fd;
  tls=https.createServer({key:await readFile(join(dir,'key.pem')),cert:await readFile(join(dir,'cert.pem'))},async(req,res)=>{
    try {
      assert.equal(req.method,'POST');assert.equal(req.url,'/rest/v1/rpc/sf_submit_supplier_application');
      assert.equal(req.headers.apikey,gatewayKey);assert.equal(req.headers.authorization,undefined);
      let body='';for await(const chunk of req){body+=chunk;assert.ok(body.length<=16000);}
      calls++;
      const response=await fetch(api+'/rpc/sf_submit_supplier_application',{method:'POST',headers:{Authorization:'Bearer '+token('service_role'),'Content-Type':'application/json'},body,signal:AbortSignal.timeout(5000)});
      const bytes=await response.text();
      if(dropNextResponse){dropNextResponse=false;req.socket.destroy();return;}
      res.writeHead(response.status,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(bytes)});res.end(bytes);
    }catch(error){bridgeError=error;res.destroy();}
  });
  tls.on('tlsClientError',()=>{});
  proxy=http.createServer((req,res)=>{res.writeHead(403);res.end();});
  proxy.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.setTimeout(15000,()=>socket.destroy());});
  proxy.on('connect',(req,socket,head)=>{
    if(req.url!==host+':443'){socket.destroy();return;}
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if(head.length)socket.unshift(head);tls.emit('connection',socket);
  });
  await listen(proxy);
  const body={request_id:randomUUID(),company:'SYNTHETIC REAL PHP RELAY',country:'Nigeria',contact_name:'Test contact',contact_role:'Owner',email:'',telephone:'+234 800 000 0001',supplier_type:'producer',sourcing_locations:'TEST ONLY',commodity:'Dried hibiscus flowers',quantity:'To confirm',availability:'To confirm',contact_permission:'application_follow_up',website:'',utm_source:'synthetic-real-php',utm_campaign:'relay-e2e'};
  // A real certificate failure must prevent delivery, not silently disable TLS verification.
  const untrusted=await startPhp(false);
  assert.equal((await post(untrusted,body)).status,503);assert.equal(calls,0);
  // Reset only this disposable test's rate file before the trusted run.
  await rm(join(dir,'private','supplier-rate.json'),{force:true});
  const origin=await startPhp(true);
  assert.equal((await post(origin,body,'https://evil.invalid')).status,403);assert.equal(calls,0);
  const first=await post(origin,body);assert.equal(first.status,200);assert.equal(first.body.reference,body.request_id);assert.equal(first.body.success,true);
  assert.equal((await post(origin,body)).status,200);
  assert.equal((await post(origin,{...body,quantity:'Changed after receipt'})).status,409);
  const uncertain={...body,request_id:randomUUID(),company:'SYNTHETIC LOST RESPONSE'};
  dropNextResponse=true;
  const lost=await post(origin,uncertain);assert.equal(lost.status,503);assert.equal(lost.body.success,false);assert.equal(lost.body.reference,uncertain.request_id);
  assert.equal((await post(origin,uncertain)).status,200);
  for(let i=0;i<3;i++)assert.equal((await post(origin,body)).status,200);
  assert.equal((await post(origin,body)).status,429);assert.equal(calls,8);assert.equal(bridgeError,null);
  const rate=await readFile(join(dir,'private','supplier-rate.json'),'utf8');assert.ok(!rate.includes('127.0.0.1')&&!rate.includes('+234')&&!rate.includes('SYNTHETIC'));
  const queue=await rest('/sf_supplier_applications?request_id=in.('+body.request_id+','+uncertain.request_id+')','viewer');
  assert.equal(queue.status,200);assert.equal(queue.body.length,2,'Retries and a lost reply create two applications total');
  const application=queue.body.find(x=>x.request_id===body.request_id);
  assert.equal(application.payload.telephone,'+2348000000001');assert.equal(application.payload.email,'');assert.equal(application.payload.source,'supplier-website');assert.equal(application.payload.utm.utm_source,'synthetic-real-php');assert.equal(application.status,'submitted');
  const review={p_id:application.id,p_version:1,p_status:'contacting',p_note:'SYNTHETIC contact/identity review',p_next_action:'TEST ONLY: collect lot evidence',p_next_action_at:'2027-01-10T12:00:00Z'};
  assert.equal((await rest('/rpc/sf_review_supplier_application','viewer',review)).status,403);
  originalActive=(await db.query('select active from sf_private.staff where user_id=$1',[users.editor])).rows[0].active;
  await db.query('update sf_private.staff set active=true where user_id=$1',[users.editor]);
  assert.equal((await rest('/rpc/sf_review_supplier_application','editor',review)).status,204);
  const converted=await rest('/rpc/sf_convert_supplier_application','editor',{p_id:application.id,p_version:2,p_organisation_id:null,p_note:'SYNTHETIC identity check only',p_next_action:'TEST ONLY: request evidence',p_next_action_at:'2027-01-12T12:00:00Z'});
  assert.equal(converted.status,200);
  const supplier=(await rest('/sf_supplier_directory?id=eq.'+converted.body,'viewer')).body[0];
  assert.equal(supplier.effective_status,'submitted');assert.equal(supplier.business_email,null);assert.equal(supplier.telephone,'+2348000000001');
  assert.equal((await rest('/sf_supplier_offers?supplier_id=eq.'+converted.body,'viewer')).body.length,0);
  const history=(await rest('/sf_supplier_application_history?application_id=eq.'+application.id+'&order=version','viewer')).body;
  assert.deepEqual(history.map(x=>x.snapshot.status),['submitted','contacting','converted']);
  console.log(JSON.stringify({scope:'disposable PHP/cURL/TLS/PostgREST/PostgreSQL integration',passed:true,production_handler_unchanged:true,real_tls_verification:true,untrusted_certificate_rejected:true,phone_only_and_source_preserved:true,exact_retry_and_changed_replay:true,lost_reply_reconciled_once:true,private_rate_limit:true,staff_queue_readback:true,viewer_write_denied:true,review_and_unqualified_conversion:true,history_versions:history.length,managed_project_used:false,hosting_tested:false}));
  await stopPhp();
} finally {
  await stopPhp();await handle?.close();for(const socket of sockets)socket.destroy();proxy?.closeAllConnections();await new Promise(resolve=>proxy?proxy.close(resolve):resolve());
  if(originalActive!==undefined)await db.query('update sf_private.staff set active=$2 where user_id=$1',[users.editor,originalActive]);
  await db.end();await rm(dir,{recursive:true,force:true});
}
