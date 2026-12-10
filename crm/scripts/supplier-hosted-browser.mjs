// One synthetic application on the temporary, authenticated Foods test path.
// No response mocking, origin replacement or TLS bypass. Credentials arrive on stdin.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

let input='';
for await (const chunk of process.stdin) input+=chunk;
const {base,username,password,body}=JSON.parse(input);
assert.match(base,/^https:\/\/staurusfoods\.com\/supplier-receipt-\d+-\d+\/$/);
assert.match(body.company,/^TEST ONLY - Foods hosted relay supplier-receipt-\d+-\d+$/);
let browser,stage="launch";
const statuses=[],observedResponses=[];
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--disable-http2']});
  const context=await browser.newContext({httpCredentials:{username,password,origin:'https://staurusfoods.com'},viewport:{width:390,height:844}});
  // This host's challenge response did not authenticate headless Chromium.
  // Supply only the temporary Basic header on this exact test path. Form body,
  // Origin, TLS and server responses remain untouched. Other destinations are denied.
  const basic='Basic '+Buffer.from(username+':'+password).toString('base64');
  await context.route('**/*',async route=>{
    if(!route.request().url().startsWith(base))return route.abort();
    await route.continue({headers:{...route.request().headers(),authorization:basic}});
  });
  const page=await context.newPage(),errors=[],posts=[];
  page.on('response',response=>{if(response.url().startsWith(base)){statuses.push({file:new URL(response.url()).pathname.split('/').pop(),status:response.status()});observedResponses.push(response);}});
  page.on('pageerror',()=>errors.push('page-error'));
  page.on('request',request=>{
    if(request.url()===base+'relay.php' && request.method()==='POST') posts.push(request);
  });
  const query=new URLSearchParams({utm_source:body.utm_source,utm_campaign:body.utm_campaign});
  stage='navigate';
  const navigation=await page.goto(base+'supply.html?'+query,{waitUntil:'networkidle'});
  assert.equal(navigation.status(),200,'Protected form must load before filling');
  stage='fill';
  for(const name of ['company','country','contact_name','contact_role','sourcing_locations','quantity','availability'])
    await page.locator(`[name=${name}]`).fill(body[name]);
  await page.locator('[name=supplier_type]').selectOption(body.supplier_type);
  await page.locator('[name=commodity]').selectOption(body.commodity);
  await page.locator('[name=contact_permission]').check();
  const submit=page.getByRole('button',{name:'Send supplier application',exact:true});
  stage='missing-contact';
  await submit.click();
  await page.getByText('Enter an email address or a telephone/WhatsApp number with country code.',{exact:true}).waitFor();
  assert.equal(posts.length,0,'Missing contact must not send a request');
  stage='missing-permission';
  await page.locator('[name=telephone]').fill(body.telephone);
  await page.locator('[name=contact_permission]').uncheck();
  await submit.click();
  assert.equal(await page.locator('[name=contact_permission]').evaluate(el=>el.validity.valueMissing),true);
  assert.equal(posts.length,0,'Missing permission must not send a request');
  await page.locator('[name=contact_permission]').check();
  stage='responsive-layout';
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.setViewportSize({width:1440,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.setViewportSize({width:390,height:844});
  stage='real-submission';
  const received=page.waitForResponse(response=>response.url()===base+'relay.php' && response.request().method()==='POST');
  await submit.click();
  const response=await received;
  assert.equal(response.status(),200);
  stage='completion';
  const result=await response.json();
  assert.equal(result.success,true);
  await page.locator('#supplier-application').waitFor({state:'hidden'});
  assert.match(await page.locator('#application-result').innerText(),new RegExp('Your reference: '+result.reference));
  assert.equal(posts.length,1);
  const payload=Object.fromEntries(new URLSearchParams(posts[0].postData()));
  assert.deepEqual(payload,{...body,request_id:result.reference});
  assert.equal((await posts[0].allHeaders()).origin,'https://staurusfoods.com');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('sf-supplier-pending-v1')),null);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({request_id:result.reference,actual_hosted_browser_form:true,real_production_origin:true,
    browser_generated_reference:true,missing_contact_and_permission_blocked:true,phone_only:true,source_preserved:true,
    success_message_and_form_hidden:true,pending_reference_cleared:true,mobile_width:390,desktop_width:1440,
    horizontal_overflow:false,response_mocking:false,http2_disabled_for_host_diagnostic:true,temporary_basic_header:true,tls_bypass:false,page_errors:0}));
} catch(error) {
  const authentication=[];
  for(const response of observedResponses){
    const sent=await response.request().allHeaders(),received=await response.allHeaders();
    authentication.push({file:new URL(response.url()).pathname.split('/').pop(),authorization_present:Boolean(sent.authorization),authorization_matches:sent.authorization==='Basic '+Buffer.from(username+':'+password).toString('base64'),challenge:received['www-authenticate']||null,server:received.server||null,cache_control:received['cache-control']||null,age:received.age||null});
  }
  console.log(JSON.stringify({failed_stage:stage,error_type:error.name,statuses,authentication}));
  console.error('Hosted browser form did not complete; reconcile the labelled fixture before retrying.');
  process.exitCode=1;
} finally { await browser?.close(); }
