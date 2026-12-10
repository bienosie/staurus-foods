// Real Chromium, synthetic fixture server only. No managed Supabase or hosted UI.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
const server = spawn(
  process.execPath,
  [new URL("./preview.mjs", import.meta.url).pathname, "--port", "3082"],
  { stdio: "ignore" },
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch("http://127.0.0.1:3082")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, "Isolated fixture server must start");
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    channel: process.env.CHROME_BIN ? undefined : "chrome",
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:3082");
  await page
    .locator("#login-form input[name=email]")
    .fill("fixture@example.invalid");
  await page.locator("#login-form input[name=password]").fill("synthetic");
  await page.locator("#login-form button").click();
  await page.locator("#enquiry-rows button").waitFor();
  await page.locator('#enquiry-rows button').click();
  await page.locator('#buyer-requirements').waitFor({state:'visible'});
  const requirement=page.locator('#requirement-form');
  assert.equal(await requirement.locator('[name=destination_country]').inputValue(), '');
  for(const [key,value] of Object.entries({quantity:'2.5',mandatory_specification:'TEST ONLY <img src=x>',source_reference:'SYNTHETIC buyer call',checked_on:'2026-12-09',next_action:'Test reviewer: clarify destination',next_action_at:'2027-01-10T12:00'}))await requirement.locator(`[name=${key}]`).fill(value);
  await requirement.locator('[name=quantity_unit]').selectOption('tonne');
  await requirement.locator('button').click();
  await page.getByText('Buyer requirements and follow-up saved. Payment arrangements remain manual.',{exact:true}).waitFor();
  assert.match(await page.locator('#buyer-requirements').textContent(),/To establish:/);
  assert.equal(await page.locator('#buyer-requirements img').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#progress-form [name=notes]').fill('TEST ONLY: clear pipeline date after requirement save');
  await page.locator('#progress-form [name=next_action_at]').fill('');
  await page.locator('#progress-form button').click();
  await page.getByText('Action and follow-up saved.',{exact:true}).waitFor();
  assert.equal(await requirement.locator('[name=next_action_at]').inputValue(),'','Cleared pipeline follow-up must not return from the requirement snapshot');
  assert.equal(await page.locator('#buyer-requirements details').count(),1);
  await page.locator("#show-suppliers").click();
  await page.locator("#supplier-list button").first().click();
  await page.locator("#supplier-detail").waitFor({ state: "visible" });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    "390px page must not overflow horizontally",
  );
  await page.locator("#supplier-offers button").first().click();
  await page
    .locator("#supplier-offer-form input[name=available_quantity]")
    .fill("1");
  assert.equal(
    await page
      .locator("#supplier-offer-form")
      .evaluate((f) => f.reportValidity()),
    true,
    "Real browser must accept whole tonnes with fractional step",
  );
  await page.locator("#supplier-offer-form button[type=submit]").click();
  await page.locator("#supplier-offer").waitFor({ state: "hidden" });
  await page.getByText("Available now: 1 tonne", { exact: false }).waitFor();
  await page.setViewportSize({ width: 1440, height: 1000 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    "Desktop page must not overflow horizontally",
  );
  await page.locator("#supplier-add-evidence").click();
  const form = page.locator("#supplier-proof-form");
  await form.locator("[name=assertion]").fill("TEST ONLY: supplier statement");
  await form.locator("[name=source_reference]").fill("Synthetic call record");
  await form.locator("[name=limits]").fill("Unverified declaration only");
  await form.locator("button[type=submit]").click();
  await page.locator("#supplier-proof").waitFor({ state: "hidden" });
  await page
    .getByText("TEST ONLY: supplier statement", { exact: false })
    .waitFor();
  await page.locator('#show-applications').click();
  await page.locator('#applications-list button').click();
  await page.locator('#application-detail').waitFor({state:'visible'});
  assert.match(await page.locator('#application-facts').textContent(), /Telephone\/WhatsApp: \+2348000000000/);
  assert.equal(await page.locator('#application-facts img').count(), 0);
  await page.locator('#application-review [name=note]').fill('SYNTHETIC: contact and identity checked');
  await page.locator('#application-review button').click();
  await page.getByText('State: contacting', {exact:false}).waitFor();
  await page.locator('#application-lookup').click();
  await page.getByRole('button',{name:'Create a distinct company identity'}).click();
  await page.locator('#application-confirm').check();
  await page.locator('#application-create').click();
  await page.getByText('State: converted', {exact:false}).waitFor();
  assert.equal(await page.locator('#application-review').isVisible(), false);
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#show-buyer-applications').click();
  await page.locator('#buyer-applications-list button').click();
  await page.locator('#buyer-application-detail').waitFor({state:'visible'});
  assert.equal(await page.locator('#buyer-application-facts img').count(),0);
  assert.equal(await page.locator('#buyer-application-convert [name=country]').inputValue(),'');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#buyer-application-review [name=note]').fill('TEST ONLY: buyer contacted, independent identity source checked');
  await page.locator('#buyer-application-review button').click();
  await page.getByText('Buyer review saved. No counterparty or payment approval has been granted.',{exact:true}).waitFor();
  await page.locator('#buyer-application-lookup').click();
  await page.locator('#buyer-application-candidates button').filter({hasText:'Select company:'}).click();
  await page.locator('#buyer-application-contacts button').click();
  const buyerConversion=page.locator('#buyer-application-convert');
  await buyerConversion.locator('[name=identity_note]').fill('TEST ONLY: company and contact checked against synthetic records; no credit approval');
  await buyerConversion.locator('[name=confirmed]').check();
  await buyerConversion.locator('#buyer-application-create').click();
  await page.locator('#buyer-application-facts').filter({hasText:'Buyer desk reference:'}).waitFor();
  assert.equal(await buyerConversion.isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#buyer-application-detail [data-task-admin]').click();
  await page.locator('#task-assignment').waitFor({state:'visible'});
  assert.match(await page.locator('#task-context').textContent(),/SYNTHETIC/);
  await page.locator('#task-assignment [name=title]').fill('SYNTHETIC <img src=x> quarterly review');
  await page.locator('#task-assignment [name=assignee]').selectOption('00000000-0000-4000-8000-000000000002');
  await page.locator('#task-assignment [name=due_on]').fill('2027-01-10');
  await page.locator('#task-assignment [name=quarterly]').check();
  await page.locator('#task-assignment [name=note]').fill('TEST ONLY: delegate a records review');
  await page.locator('#task-assignment button').click();
  await page.getByText('Task assigned. No invitation, email or access change was sent.',{exact:true}).waitFor();
  assert.equal(await page.locator('#task-heading img').count(),0);
  assert.match(await page.locator('#task-facts').textContent(),/colleague@example.invalid/);
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Task screen must fit a mobile viewport');
  await page.locator('#task-progress [name=status]').selectOption('completed');
  await page.locator('#task-progress [name=note]').fill('TEST ONLY: reviewed and recorded next quarterly date');
  await page.locator('#task-progress button').click();
  await page.getByText('Task progress recorded. Any next quarterly review date is shown on the task.',{exact:true}).waitFor();
  assert.match(await page.locator('#task-facts').textContent(),/2027-03-10/);
  await page.setViewportSize({width:1440,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator("#logout").click();
  await page.locator("#login-panel").waitFor({ state: "visible" });
  assert.equal(await page.locator("#supplier-meta").textContent(), "");
  assert.equal(await page.locator("#application-facts").textContent(), "");
  assert.equal(await page.locator("#buyer-application-facts").textContent(), "");
  const submissions=[];
  await page.route('**/api/supplier.php', async route=>{
    const body=new URLSearchParams(route.request().postData()); submissions.push(Object.fromEntries(body));
    await route.fulfill({status:submissions.length===1?503:200,contentType:'application/json',body:JSON.stringify({success:submissions.length>1,reference:body.get('request_id'),message:submissions.length===1?'Receipt is unconfirmed. Retry the same details.':'Recorded for review. Registration is not approval.'})});
  });
  await page.goto('http://127.0.0.1:3082/supply.html?utm_source=synthetic-browser');
  for(const [name,value] of Object.entries({company:'SYNTHETIC',country:'Nigeria',contact_name:'Synthetic contact',contact_role:'Owner',telephone:'+2348000000000',sourcing_locations:'Test only',quantity:'To confirm',availability:'To confirm'}))await page.locator(`[name=${name}]`).fill(value);
  await page.locator('[name=supplier_type]').selectOption('producer');
  await page.locator('[name=commodity]').selectOption('Dried hibiscus flowers');
  await page.locator('[name=contact_permission]').check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#supplier-application button').click();
  await page.getByText('Receipt is unconfirmed. Retry the same details.',{exact:true}).waitFor();
  await page.locator('#supplier-application button').click();
  await page.locator('#supplier-application').waitFor({state:'hidden'});
  assert.equal(submissions.length,2); assert.equal(submissions[0].request_id,submissions[1].request_id);
  assert.equal(submissions[1].email,'');assert.equal(submissions[1].utm_source,'synthetic-browser');
  await page.setViewportSize({width:1440,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const buyerSubmissions=[];
  await page.route('**/api/enquiry.php',async route=>{
    const details=Object.fromEntries(new URLSearchParams(route.request().postData()));
    buyerSubmissions.push(details);
    await route.fulfill({status:buyerSubmissions.length===1?503:200,contentType:'application/json',body:JSON.stringify({success:buyerSubmissions.length>1,reference:details.request_id,message:buyerSubmissions.length===1?'Buyer receipt unconfirmed.':'Buyer enquiry recorded for review.'})});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto('http://127.0.0.1:3082/enquire.html?utm_source=synthetic-buyer-browser');
  const fillBuyer=async()=>{
    for(const [name,value] of Object.entries({name:'SYNTHETIC CONTACT',company:'SYNTHETIC BUYER',email:'fixture@example.invalid',destination:'Test destination',quantity:'1 test unit',requirements:'TEST ONLY'}))await page.locator(`#buyer-form [name=${name}]`).fill(value);
    await page.locator('#buyer-form [name=commodity]').selectOption('Dried hibiscus flowers');
    await page.locator('#buyer-form [name=privacy_confirmation]').check();
  };
  await fillBuyer();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('#buyer-form button').click();
  await page.locator('#form-status').filter({hasText:'Buyer receipt unconfirmed.'}).waitFor();
  const savedBuyer=await page.evaluate(()=>sessionStorage.getItem('sf-buyer-pending-v1'));
  assert.ok(savedBuyer&&!savedBuyer.includes('SYNTHETIC'));
  await page.reload();
  await page.locator('#form-status').filter({hasText:'earlier enquiry is unconfirmed'}).waitFor();
  await fillBuyer();
  await page.locator('#buyer-form [name=quantity]').fill('Changed');
  await page.locator('#buyer-form button').click();
  await page.locator('#form-status').filter({hasText:'before changing them'}).waitFor();
  assert.equal(buyerSubmissions.length,1);
  await page.locator('#buyer-form [name=quantity]').fill('1 test unit');
  await page.locator('#buyer-form button').click();
  await page.locator('#form-status').filter({hasText:'Buyer enquiry recorded for review.'}).waitFor();
  assert.equal(buyerSubmissions.length,2);
  assert.equal(buyerSubmissions[0].request_id,buyerSubmissions[1].request_id);
  assert.equal(buyerSubmissions[1].utm_source,'synthetic-buyer-browser');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('sf-buyer-pending-v1')),null);
  assert.equal(await page.locator('#buyer-form [name=company]').inputValue(),'');
  await page.setViewportSize({width:1440,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      scope: "synthetic-browser-only",
      mobile_width: 390,
      desktop_width: 1440,
      horizontal_overflow: false,
      real_browser_number_validation: true,
      stock_edit_readback: true,
      evidence_create_readback: true,
      logout_clears_private_content: true,
      task_delegation_and_quarterly_review: true,
      page_errors: errors,
    }),
  );
} finally {
  await browser?.close();
  server.kill();
}
