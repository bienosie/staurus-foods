import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { Window } from 'happy-dom';

const key='sf-buyer-pending-v1';
const script=await readFile(new URL('../../site/assets/main.js',import.meta.url),'utf8');
const html=await readFile(new URL('../../site/enquire.html',import.meta.url),'utf8');
async function until(predicate){
  for(let i=0;i<100;i++){
    if(predicate()) return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.fail('Expected buyer submission state');
}
function setup(t,{saved,storageBlocked=false}={}){
  const window=new Window({url:'https://example.invalid/enquire.html?utm_source=synthetic'});
  window.document.write(html);
  if(saved) window.sessionStorage.setItem(key,saved);
  const calls=[];
  const fixture={respond:async()=>{throw new TypeError('Synthetic lost response');}};
  const storage=storageBlocked?{getItem(){return null;},setItem(){throw new Error('Storage unavailable');}}:window.sessionStorage;
  runInNewContext(script,{
    window,document:window.document,sessionStorage:storage,crypto:webcrypto,
    URLSearchParams,TextEncoder,AbortSignal,FormData:window.FormData,
    fetch:async(url,options)=>{calls.push({url,...options});return fixture.respond(options);}
  });
  const form=window.document.getElementById('buyer-form');
  for(const [name,value] of Object.entries({name:'SYNTHETIC CONTACT',company:'SYNTHETIC COMPANY',email:'fixture@example.invalid',destination:'Test destination',commodity:'Dried hibiscus flowers',quantity:'1 test unit',requirements:'TEST ONLY'})) form.elements[name].value=value;
  form.elements.privacy_confirmation.checked=true;
  const status=window.document.getElementById('form-status');
  const send=async()=>{
    form.dispatchEvent(new window.Event('submit',{cancelable:true,bubbles:true}));
    await until(()=>!form.querySelector('button').disabled);
  };
  t.after(()=>window.happyDOM.abort());
  return {window,form,status,calls,fixture,send};
}
const response=(status,body)=>new Response(JSON.stringify(body),{status});

test('uncertain buyer request survives refresh, preserves campaign and blocks changed details',async t=>{
  const first=setup(t);
  await first.send();
  assert.equal(first.calls.length,1);
  const saved=first.window.sessionStorage.getItem(key);
  assert.deepEqual(Object.keys(JSON.parse(saved)).sort(),['hash','id','uncertain']);
  assert.ok(!saved.includes('SYNTHETIC')&&!saved.includes('fixture@'));
  const second=setup(t,{saved});
  assert.match(second.status.textContent,/earlier enquiry is unconfirmed/);
  second.form.elements.submitted_at.value='different timestamp';
  await second.send();
  const original=new URLSearchParams(first.calls[0].body);
  const retried=new URLSearchParams(second.calls[0].body);
  assert.equal(original.get('request_id'),retried.get('request_id'));
  assert.equal(retried.get('utm_source'),'synthetic');
  second.form.elements.quantity.value='Changed';
  await second.send();
  assert.equal(second.calls.length,1);
  assert.match(second.status.textContent,/before changing them/);
});

test('matching receipt clears pending reference and allows a new enquiry',async t=>{
  const f=setup(t);
  f.fixture.respond=async options=>response(200,{success:true,message:'Recorded for review.',reference:new URLSearchParams(options.body).get('request_id')});
  await f.send();
  assert.match(f.status.textContent,/Recorded for review/);
  assert.equal(f.window.sessionStorage.getItem(key),null);
  assert.equal(f.form.elements.company.value,'');
  assert.equal(f.calls[0].redirect,'error');
  assert.equal(f.calls[0].cache,'no-store');
  assert.ok(f.calls[0].signal instanceof AbortSignal);
});

test('mismatched receipt, invalid JSON and timeout retain the pending reference',async t=>{
  for(const failure of [async()=>response(200,{success:true,reference:webcrypto.randomUUID()}),async()=>new Response('not JSON'),async()=>{throw new DOMException('Timed out','TimeoutError');}]){
    const f=setup(t);
    f.fixture.respond=failure;
    await f.send();
    assert.ok(f.window.sessionStorage.getItem(key));
    assert.notEqual(f.form.elements.company.value,'');
  }
});

test('first validation failure allows correction, later failure cannot erase an uncertain reference',async t=>{
  const f=setup(t);
  f.fixture.respond=async()=>response(400,{success:false,message:'Please review details.'});
  await f.send();
  assert.equal(f.window.sessionStorage.getItem(key),null);
  f.form.elements.quantity.value='Corrected';
  f.fixture.respond=async()=>response(503,{success:false,message:'Unconfirmed'});
  await f.send();
  const saved=f.window.sessionStorage.getItem(key);
  f.fixture.respond=async()=>response(400,{success:false,message:'Please review details.'});
  await f.send();
  assert.equal(f.window.sessionStorage.getItem(key),saved);
});

test('double submit cannot race while hashing or waiting for the response',async t=>{
  const f=setup(t);
  let release;
  f.fixture.respond=()=>new Promise(resolve=>{release=resolve;});
  const first=f.send();
  f.form.dispatchEvent(new f.window.Event('submit',{cancelable:true}));
  await until(()=>Boolean(release));
  assert.equal(f.calls.length,1);
  assert.ok(f.form.elements.company.disabled);
  release(response(503,{success:false,message:'Unconfirmed'}));
  await first;
  assert.equal(f.form.elements.company.disabled,false);
});

test('blocked storage or corrupt pending reference cannot send an untraceable enquiry',async t=>{
  for(const options of [{storageBlocked:true},{saved:'invalid JSON'},{saved:JSON.stringify({id:'bad',hash:'bad'})}]){
    const f=setup(t,options);
    await f.send();
    assert.equal(f.calls.length,0);
    assert.notEqual(f.form.elements.company.value,'');
  }
});

test('legacy email acknowledgement remains supported without claiming database capture',async t=>{
  const f=setup(t);
  f.fixture.respond=async()=>response(200,{success:true,message:'Accepted for delivery.'});
  await f.send();
  assert.equal(f.status.textContent,'Accepted for delivery.');
  assert.equal(f.window.sessionStorage.getItem(key),null);
});
