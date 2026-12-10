// Read-only authentication diagnosis. No database key, SFTP, POST or configuration changes.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

assert.equal(process.env.GITHUB_REPOSITORY,'bienosie/staurus-foods');
assert.equal(process.env.GITHUB_REF,'refs/heads/feature/phase-2-buyer-crm');
const target='https://preview.staurusfoods.com/recovery-download-48508664411/index.html';
const username=process.env.PREVIEW_HTTP_USER||'staurus-preview';
const password=process.env.PREVIEW_HTTP_PASSWORD;
assert.ok(password);
const basic='Basic '+Buffer.from(username+':'+password).toString('base64');
const selected=['server','content-type','www-authenticate','cache-control','via','x-cache','x-mitmproxy-blocked-reason'];
function summarise(status,headers,body){
  const result={status,headers:Object.fromEntries(selected.filter(k=>headers[k]).map(k=>[k,headers[k]]))};
  if(status===401||status===403){
    // Only a short rejected-response message. Never log authenticated content or headers containing credentials.
    const plain=body.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
    result.rejection_message=plain.split(password).join('[redacted]').split(basic).join('[redacted]').slice(0,320);
  }
  return result;
}
async function direct(label,headers){
  const response=await fetch(target,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
  console.log(JSON.stringify({probe:label,...summarise(response.status,Object.fromEntries(response.headers),await response.text())}));
}
let browser;
try{
  await direct('native-anonymous',{});
  await direct('native-authenticated',{authorization:basic});
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
  const context=await browser.newContext({httpCredentials:{username,password,origin:'https://preview.staurusfoods.com'}});
  const page=await context.newPage();
  const response=await page.goto(target,{waitUntil:'domcontentloaded',timeout:20000});
  const requestHeaders=await response.request().allHeaders();
  console.log(JSON.stringify({probe:'chromium-authenticated',...summarise(response.status(),await response.allHeaders(),await response.text()),
    authorization_observed:!!requestHeaders.authorization,authorization_matches:requestHeaders.authorization===basic,
    request_profile:Object.fromEntries(['user-agent','accept','sec-fetch-dest','sec-fetch-mode','sec-fetch-site'].filter(k=>requestHeaders[k]).map(k=>[k,requestHeaders[k]]))}));
  const browserHeaders=Object.fromEntries(['user-agent','accept','sec-fetch-dest','sec-fetch-mode','sec-fetch-site'].filter(k=>requestHeaders[k]).map(k=>[k,requestHeaders[k]]));
  await direct('native-browser-profile',{...browserHeaders,authorization:basic});
  await direct('native-browser-agent-only',{'user-agent':requestHeaders['user-agent'],authorization:basic});
  console.log(JSON.stringify({read_only:true,requests_used:'GET only',server_key_used:false,hosting_changed:false}));
}catch(error){console.error('Read-only browser diagnosis stopped: '+error.name);process.exitCode=1;}
finally{await browser?.close();}
