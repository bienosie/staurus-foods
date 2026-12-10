// Real PHP/cURL -> trusted local TLS -> PostgREST -> disposable PostgreSQL.
// Local mail sink only. The managed hostname must resolve to loopback.
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {mkdtemp,readFile,mkdir,copyFile,writeFile,rm,open,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import {connectTestDatabase,users} from './prepare.mjs';

const host='fpseihhfrkhpbmpahqgm.supabase.co',api='http://127.0.0.1:33000';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal((await lookup(host)).address,'127.0.0.1');
const db=await connectTestDatabase();
const dir=await mkdtemp(join(tmpdir(),'foods-buyer-relay-'));
const gatewayKey='sb_secret_SYNTHETIC_BUYER_ONLY';
const parts=[{alg:'HS256',typ:'JWT'},{role:'service_role',exp:Math.floor(Date.now()/1000)+600}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url'));
const jwt=parts.join('.')+'.'+createHmac('sha256','staurus-foods-ci-only-signing-key-0000000000000000').update(parts.join('.')).digest('base64url');
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
const sockets=new Set();
let child,proxy,tls,handle,calls=0,dropNextResponse=false,bridgeError=null,originalActive;
function staffToken(sub){
  const chunks=[{alg:'HS256',typ:'JWT'},{role:'authenticated',sub,exp:Math.floor(Date.now()/1000)+600}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url'));
  return chunks.join('.')+'.'+createHmac('sha256','staurus-foods-ci-only-signing-key-0000000000000000').update(chunks.join('.')).digest('base64url');
}
async function staff(path,user,body){
  const response=await fetch(api+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+staffToken(user),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,body:response.status===204?null:await response.json()};
}
async function stopPhp(){
  if(child){const proc=child;child=null;if(proc.exitCode===null&&proc.signalCode===null)await new Promise(resolve=>{proc.once('exit',resolve);proc.kill();});}
}
async function startPhp(trusted,mailFailure=false){
  await stopPhp();
  const reserve=http.createServer(),port=await listen(reserve);await new Promise(resolve=>reserve.close(resolve));
  child=spawn('php',['-d',`curl.cainfo=${join(dir,trusted?'cert.pem':'untrusted.pem')}`,'-d',`sys_temp_dir=${dir}`,'-d',`sendmail_path=${mailFailure?'/bin/false':join(dir,'sendmail')}`,'-d','display_errors=0','-S',`127.0.0.1:${port}`,'-t',join(dir,'web')],{
    env:{...process.env,SF_CRM_ENABLED:'true',SF_BUYER_RATE_DIR:join(dir,'rate'),SF_CRM_URL:'https://'+host,SF_CRM_SECRET_KEY:gatewayKey,SF_TEST_MAIL:join(dir,'mail.txt'),https_proxy:`http://127.0.0.1:${proxy.address().port}`,HTTPS_PROXY:`http://127.0.0.1:${proxy.address().port}`,http_proxy:'',HTTP_PROXY:'',ALL_PROXY:'',all_proxy:'',NO_PROXY:'',no_proxy:''},stdio:['ignore',handle.fd,handle.fd]
  });
  const origin=`http://127.0.0.1:${port}`;
  for(let i=0;i<50;i++){try{if((await fetch(origin+'/enquiry.php')).status===405)return origin;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
  throw Error('Local PHP failed to start');
}
async function post(origin,body){
  const response=await fetch(origin+'/enquiry.php',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Origin:'https://staurusfoods.com'},body:new URLSearchParams(body),signal:AbortSignal.timeout(15000)});
  return {status:response.status,body:await response.json()};
}
async function resetDisposableRate(){
  await rm(join(dir,'rate','buyer-rate.json'),{force:true});
}
async function mailCount(){try{return (await readFile(join(dir,'mail.txt'),'utf8')).split('New buyer enquiry received').length-1;}catch{return 0;}}
try{
  await mkdir(join(dir,'web'));await mkdir(join(dir,'rate'),{mode:0o700});
  for(const name of ['enquiry.php','crm.php','buyer-config.php'])await copyFile(new URL('../../../site/api/'+name,import.meta.url),join(dir,'web',name));
  await writeFile(join(dir,'sendmail'),'#!/bin/sh\ncat >> "$SF_TEST_MAIL"\n',{mode:0o700});
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem'),'-subj','/CN='+host,'-addext','subjectAltName=DNS:'+host,'-days','1'],{stdio:'ignore'});
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'untrusted.key'),'-out',join(dir,'untrusted.pem'),'-subj','/CN=untrusted.invalid','-days','1'],{stdio:'ignore'});
  handle=await open(join(dir,'php.log'),'w');
  tls=https.createServer({key:await readFile(join(dir,'key.pem')),cert:await readFile(join(dir,'cert.pem'))},async(req,res)=>{
    try{
      assert.equal(req.method,'POST');assert.equal(req.url,'/rest/v1/rpc/sf_submit_buyer_application');
      assert.equal(req.headers.apikey,gatewayKey);assert.equal(req.headers.authorization,undefined);
      let body='';for await(const chunk of req){body+=chunk;assert.ok(body.length<=16000);}
      calls++;
      const response=await fetch(api+'/rpc/sf_submit_buyer_application',{method:'POST',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(5000)});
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
  const body={request_id:randomUUID(),name:'SYNTHETIC BUYER',company:'SYNTHETIC BUYER RELAY',email:'buyer@example.invalid',destination:'Test destination',commodity:'Dried hibiscus flowers',quantity:'1 test unit',type:'Product quotation',requirements:'TEST ONLY',privacy_confirmation:'Accepted',submitted_at:'1',website:'',utm_source:'synthetic-buyer-relay'};
  const untrusted=await startPhp(false);
  assert.equal((await post(untrusted,body)).status,503);assert.equal(calls,0);assert.equal(await mailCount(),0);
  await resetDisposableRate();
  const origin=await startPhp(true);
  const first=await post(origin,body);
  assert.equal(first.status,200);assert.equal(first.body.reference,body.request_id);
  assert.equal((await post(origin,body)).status,200);
  assert.equal((await post(origin,{...body,quantity:'Changed'})).status,409);
  assert.equal(await mailCount(),2,'Retries can repeat the same alert; a conflict must never send one');
  await resetDisposableRate();
  const uncertain={...body,request_id:randomUUID(),company:'SYNTHETIC BUYER LOST RESPONSE'};
  dropNextResponse=true;
  const lost=await post(origin,uncertain);
  assert.equal(lost.status,503);assert.equal(lost.body.reference,uncertain.request_id);
  assert.equal(await mailCount(),2,'A lost database reply must not fall back to email');
  assert.equal((await post(origin,uncertain)).status,200);
  assert.equal(await mailCount(),3);
  const noMail=await startPhp(true,true);
  const recorded=await post(noMail,uncertain);
  assert.equal(recorded.status,200);assert.equal(recorded.body.reference,uncertain.request_id);assert.match(recorded.body.message,/recorded for review/);
  assert.equal(await mailCount(),3);
  const rows=(await db.query('select request_id,payload,status,enquiry_id from public.sf_buyer_applications where request_id=any($1::uuid[])',[[body.request_id,uncertain.request_id]])).rows;
  assert.equal(rows.length,2,'Only two applications despite retries and lost response');
  for(const row of rows){assert.equal(row.enquiry_id,null);assert.equal(row.status,'submitted');assert.equal(row.payload.source,'buyer-website');assert.equal(row.payload.utm.utm_source,'synthetic-buyer-relay');assert.equal(row.payload.privacy_confirmation,'Accepted');assert.equal(row.payload.quantity,'1 test unit');}
  const queue=await staff('/sf_buyer_applications?request_id=eq.'+body.request_id,users.viewer);
  assert.equal(queue.status,200);assert.equal(queue.body.length,1);const application=queue.body[0];
  const anonymous=await fetch(api+'/sf_buyer_applications?select=id');assert.equal(anonymous.status,401);
  assert.deepEqual((await staff('/sf_buyer_applications?select=id',users.outsider)).body,[]);
  const review={p_id:application.id,p_version:1,p_status:'contacting',p_note:'SYNTHETIC: contact discussion and identity review',p_next_action:'Confirm written specification',p_next_action_at:'2027-01-10T12:00:00Z'};
  assert.equal((await staff('/rpc/sf_review_buyer_application',users.viewer,review)).status,403);
  originalActive=(await db.query('select active from sf_private.staff where user_id=$1',[users.editor])).rows[0].active;
  await db.query('update sf_private.staff set active=true where user_id=$1',[users.editor]);
  assert.equal((await staff('/rpc/sf_review_buyer_application',users.editor,review)).status,204);
  assert.equal((await staff('/rpc/sf_review_buyer_application',users.editor,review)).status,409);
  const convert={p_id:application.id,p_version:2,p_organisation_id:null,p_legal_name:'SYNTHETIC CHECKED BUYER RELAY',p_country:'Test company country',p_contact_id:null,p_identity_confirmed:true,p_note:'TEST ONLY: independent synthetic company/contact evidence, no credit check',p_next_action:'Obtain specification',p_next_action_at:'2027-01-12T12:00:00Z'};
  assert.equal((await staff('/rpc/sf_convert_buyer_application',users.viewer,convert)).status,403);
  const converted=await staff('/rpc/sf_convert_buyer_application',users.editor,convert);assert.equal(converted.status,200);
  assert.equal((await staff('/rpc/sf_convert_buyer_application',users.editor,convert)).status,409);
  const joined=await staff('/sf_enquiries?id=eq.'+converted.body+'&select=*,sf_contacts(name,business_email,sf_organisations(legal_name,country,verification_status))',users.viewer);
  assert.equal(joined.status,200);assert.equal(joined.body.length,1);assert.equal(joined.body[0].status,'new');assert.equal(joined.body[0].source,'buyer-website');assert.equal(joined.body[0].sf_contacts.sf_organisations.verification_status,'unverified');
  const history=await staff('/sf_buyer_application_history?application_id=eq.'+application.id+'&order=version',users.viewer);
  assert.deepEqual(history.body.map(x=>x.snapshot.status),['submitted','contacting','converted']);
  assert.deepEqual(history.body[2].snapshot.payload,application.payload);
  assert.equal(bridgeError,null);
  console.log(JSON.stringify({scope:'disposable buyer PHP/cURL/TLS/PostgREST/PostgreSQL',passed:true,untrusted_tls_rejected:true,exact_retry_and_changed_replay:true,lost_response_reconciled_once:true,uncertain_capture_never_emailed:true,mail_failure_preserves_receipt:true,intake_creates_only_review_claims:true,staff_review_and_deliberate_conversion:true,original_claim_and_history_preserved:true,viewer_write_and_anonymous_read_denied:true,new_company_unverified:true,external_mail_sent:false,managed_project_used:false,hosting_tested:false}));
}finally{
  await stopPhp();await handle?.close();for(const socket of sockets)socket.destroy();proxy?.closeAllConnections();await new Promise(resolve=>proxy?proxy.close(resolve):resolve());
  if(originalActive!==undefined)await db.query('update sf_private.staff set active=$2 where user_id=$1',[users.editor,originalActive]);
  await db.end();await rm(dir,{recursive:true,force:true});
}
