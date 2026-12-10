import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Window } from 'happy-dom';
import { Recovery, recoveryDestination, takeRecoveryToken, mountRecovery } from '../web/recovery.js';

const config = {url:'https://isolated.supabase.co',publishableKey:'sb_publishable_test'};
const destination = 'https://preview.staurusfoods.com/crm-' + 'a'.repeat(40) + '/recovery.html';
const user = {id:'synthetic-user',email:'staff@example.invalid'};
const jwt = (changes={}) => 'header.' + Buffer.from(JSON.stringify({
  sub:user.id,iss:config.url+'/auth/v1',role:'authenticated',exp:Math.floor(Date.now()/1000)+600,...changes,
})).toString('base64url') + '.signature';
const response = (data, status=200) => new Response(JSON.stringify(data),{status});

test('recovery tokens are removed from the URL before use; other callbacks are rejected', () => {
  const token=jwt();
  const window=new Window({url:destination+'?old=1#type=recovery&access_token='+token+'&refresh_token=private'});
  assert.equal(takeRecoveryToken(window.location,window.history),token);
  assert.equal(window.location.href,destination);
  assert.equal(window.localStorage.length,0);
  assert.equal(window.sessionStorage.length,0);
  for (const suffix of ['#type=signup&access_token='+token,'#error=expired&error_description=private','?code=private']) {
    window.location.href=destination+suffix;
    assert.throws(()=>takeRecoveryToken(window.location,window.history),/invalid|expired/);
    assert.equal(window.location.href,destination);
  }
});

test('reset mail is bound to the protected release and contains no session bearer', async () => {
  let calls=0;
  const recovery=new Recovery(config,async(url,options)=>{
    calls++;
    assert.equal(url,config.url+'/auth/v1/recover?redirect_to='+encodeURIComponent(destination));
    assert.equal(options.headers.Authorization,undefined);
    assert.deepEqual(JSON.parse(options.body),{email:user.email});
    assert.equal(options.credentials,'omit');
    return response({});
  });
  recovery.api.token='old-session';
  await recovery.send(user.email,destination);
  for (const target of ['https://outside.invalid/recovery.html',destination.replace('https:','http:'),
    destination.replace('/recovery.html','/other.html'),destination.replace('preview.',''),
    destination.replace('https://','https://user:password@')]) {
    assert.throws(()=>recoveryDestination(target));
    await assert.rejects(recovery.send(user.email,target));
  }
  assert.equal(calls,1);
});

test('recovery authenticates the token with the server and never loads buyer data', async () => {
  const calls=[];
  const token=jwt();
  const recovery=new Recovery(config,async(url,options)=>{
    calls.push({url,options});
    assert.equal(options.headers.Authorization,'Bearer '+token);
    return response(user);
  });
  assert.equal(await recovery.open(token),user.email);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,config.url+'/auth/v1/user');
  assert.ok(recovery.expiresAt <= Date.now()+600000);
  for (const token of [jwt({iss:'https://other.supabase.co/auth/v1'}),jwt({role:'service_role'}),jwt({exp:1})]) {
    await assert.rejects(recovery.open(token),/invalid|expired/);
    assert.equal(recovery.api.token,null);
  }
  assert.equal(calls.length,1);
  for (const fetcher of [async()=>response(user,401),async()=>response({...user,id:'different'})]) {
    const invalid=new Recovery(config,fetcher);
    await assert.rejects(invalid.open(jwt()));
    assert.equal(invalid.api.token,null);
  }
});

test('password update validates confirmation, sends only the password, signs out and clears session',async()=>{
  const calls=[];
  const recovery=new Recovery(config,async(url,options)=>{
    calls.push({url,options});
    return response(url.endsWith('scope=global')?{}:user);
  });
  await recovery.open(jwt());
  await assert.rejects(recovery.save('short','short'));
  await assert.rejects(recovery.save('new-fixture-password','different'));
  assert.equal(calls.length,1);
  assert.deepEqual(await recovery.save('new-fixture-password','new-fixture-password'),{signedOut:true});
  assert.equal(calls[1].options.method,'PUT');
  assert.deepEqual(JSON.parse(calls[1].options.body),{password:'new-fixture-password'});
  assert.ok(calls[2].url.endsWith('/auth/v1/logout?scope=global'));
  assert.equal(recovery.api.token,null);
  assert.equal(recovery.user,null);
  await assert.rejects(recovery.save('new-fixture-password','new-fixture-password'),/expired/);
});

test('expired or rejected recovery does not retain credentials or claim password success',async()=>{
  let calls=0;
  const recovery=new Recovery(config,async(url,options)=>{
    calls++;
    return response(options.method==='PUT'?{code:'weak_password'}:user,options.method==='PUT'?422:200);
  });
  await recovery.open(jwt());
  recovery.expiresAt=1;
  await assert.rejects(recovery.save('new-fixture-password','new-fixture-password'),/expired/);
  assert.equal(calls,1);
  await recovery.open(jwt());
  await assert.rejects(recovery.save('new-fixture-password','new-fixture-password'));
  assert.equal(recovery.api.token,null);
});

test('recovery page clears callback before network and password fields before submission',async()=>{
  const window=new Window({url:destination+'#type=recovery&access_token='+jwt()+'&refresh_token=secret'});
  window.document.write(await readFile(new URL('../web/recovery.html',import.meta.url),'utf8'));
  window.SF_CRM_CONFIG=config;
  const $=id=>window.document.getElementById(id);
  const calls=[];
  window.fetch=async(url,options)=>{
    assert.equal(window.location.href,destination);
    if(options.method==='PUT') assert.equal($('set-password').elements.password.value,'');
    calls.push(url);
    return response(url.endsWith('scope=global')?{}:user);
  };
  await mountRecovery(window);
  assert.equal($('request-recovery').hidden,true);
  assert.equal($('set-password').hidden,false);
  const form=$('set-password');
  form.elements.password.value=form.elements.confirmation.value='new-fixture-password';
  form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.match($('recovery-notice').textContent,/Password updated/);
  assert.equal(form.hidden,true);
  assert.equal(form.elements.password.value,'');
  assert.equal(calls.length,3);
  assert.equal(window.localStorage.length,0);
  assert.equal(window.sessionStorage.length,0);
  await window.happyDOM.abort();
});
