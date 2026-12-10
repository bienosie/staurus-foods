import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { connectTestDatabase, users } from "./prepare.mjs";
const origin = "http://127.0.0.1:33000";
const secret = "staurus-foods-ci-only-signing-key-0000000000000000";
function token(role = "authenticated", sub = users.editor, key = secret) {
  const parts = [
    { alg: "HS256", typ: "JWT" },
    { role, sub, exp: Math.floor(Date.now() / 1000) + 600 },
  ].map((x) => Buffer.from(JSON.stringify(x)).toString("base64url"));
  return (
    parts.join(".") +
    "." +
    createHmac("sha256", key).update(parts.join(".")).digest("base64url")
  );
}
const tokens = {
  editor: token(),
  viewer: token("authenticated", users.viewer),
  outsider: token("authenticated", users.outsider),
  service: token("service_role"),
};
async function request(path, role, body, method = body ? "POST" : "GET") {
  const response = await fetch(origin + path, {
    method,
    headers: {
      ...(role ? { Authorization: "Bearer " + tokens[role] } : {}),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10000),
  });
  return {
    status: response.status,
    data: response.status === 204 ? null : await response.json(),
  };
}
const payload = {
  name: "Synthetic HTTP contact",
  company: "HTTP TEST ONLY, NOT A BUYER",
  email: "fixture@example.invalid",
  commodity: "Dried hibiscus flowers",
  quantity: "1 test unit",
  destination: "Test destination",
  requirements: "Synthetic API test, no commercial order",
  privacy_confirmation: "Accepted",
};
let client, enquiry;
before(async () => {
  client = await connectTestDatabase();
  for (let n = 0; n < 20; n++) {
    try {
      const r = await fetch(origin, { signal: AbortSignal.timeout(1000) });
      if (r.status === 200) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Local PostgREST did not become ready.");
});
after(async () => {
  await client?.end();
});
test("real API rejects anonymous reads and forged JWTs", async () => {
  const anon = await request("/sf_enquiries?select=id");
  assert.equal(anon.status, 401);
  assert.equal(anon.data.code, "42501");
  const result = await fetch(origin + "/sf_enquiries?select=id", {
    headers: {
      Authorization:
        "Bearer " + token("authenticated", users.editor, "wrong-key"),
    },
  });
  assert.equal(result.status, 401);
});
test("simultaneous service retries produce one enquiry and a real joined dashboard response", async () => {
  const body = { p_request_id: randomUUID(), p_payload: payload };
  const result = await Promise.all([
    request("/rpc/sf_create_enquiry", "service", body),
    request("/rpc/sf_create_enquiry", "service", body),
  ]);
  assert.equal(result[0].status, 200);
  assert.equal(result[1].status, 200);
  enquiry = result[0].data;
  assert.equal(result[1].data, enquiry);
  const joined = await request(
    "/sf_enquiries?select=*,sf_contacts(name,business_email,sf_organisations(id,legal_name,country,verification_status))&order=created_at.desc,id.desc&limit=100&offset=0",
    "editor",
  );
  assert.equal(joined.status, 200);
  assert.equal(joined.data.length, 1);
  assert.equal(
    joined.data[0].sf_contacts.sf_organisations.legal_name,
    payload.company,
  );
  const changed = await request("/rpc/sf_create_enquiry", "service", {
    ...body,
    p_payload: { ...payload, quantity: "different" },
  });
  assert.equal(changed.status, 400);
});
test("outsider cannot ingest and sees no records; viewer cannot write", async () => {
  const outsider = await request("/sf_enquiries?select=id", "outsider");
  assert.deepEqual(outsider.data, []);
  assert.equal(
    (
      await request("/rpc/sf_create_enquiry", "outsider", {
        p_request_id: randomUUID(),
        p_payload: payload,
      })
    ).status,
    403,
  );
  const viewer = await request("/sf_enquiries?select=id", "viewer");
  assert.equal(viewer.data.length, 1);
  assert.equal(
    (
      await request("/sf_samples", "viewer", {
        enquiry_id: enquiry,
        lot_id: "DENIED",
        cost: 0,
        currency: "GBP",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/rpc/sf_progress_enquiry", "viewer", {
        p_id: enquiry,
        p_version: 1,
        p_status: "won",
        p_notes: "Denied test",
        p_next_action_at: null,
      })
    ).status,
    403,
  );
});
test("staff progress has a persisted activity and rejects stale writes", async () => {
  const update = {
    p_id: enquiry,
    p_version: 1,
    p_status: "validated",
    p_notes: "Synthetic qualification evidence",
    p_next_action_at: "2027-01-01T10:00:00Z",
  };
  assert.equal(
    (await request("/rpc/sf_progress_enquiry", "editor", update)).status,
    204,
  );
  assert.equal(
    (await request("/rpc/sf_progress_enquiry", "editor", update)).status,
    409,
  );
  const current = await request(
    `/sf_enquiries?id=eq.${enquiry}&select=status,version`,
    "editor",
  );
  assert.equal(current.data[0].version, 2);
  assert.equal(current.data[0].status, "validated");
  const activity = await request(
    `/sf_activities?enquiry_id=eq.${enquiry}&select=notes,action_type`,
    "viewer",
  );
  assert.ok(activity.data.some((a) => a.notes === update.p_notes));
  assert.equal(
    (
      await request(
        `/sf_enquiries?id=eq.${enquiry}`,
        "editor",
        { status: "won" },
        "PATCH",
      )
    ).status,
    403,
  );
});
test("sample and quote writes round-trip through the actual API", async () => {
  const sample = await request("/sf_samples", "editor", {
    enquiry_id: enquiry,
    lot_id: "HTTP-TEST-LOT",
    cost: 0,
    currency: "GBP",
  });
  assert.equal(sample.status, 201);
  assert.equal(
    (
      await request(
        `/sf_samples?id=eq.${sample.data[0].id}`,
        "editor",
        { result: "accepted" },
        "PATCH",
      )
    ).status,
    200,
  );
  const quote = await request("/sf_quotes", "editor", {
    enquiry_id: enquiry,
    quote_reference: "HTTP-TEST-Q1",
    price: 10,
    price_basis: "per test unit",
    currency: "USD",
    incoterm: "FCA",
    named_place: "Synthetic location",
    valid_until: "2027-01-01",
  });
  assert.equal(quote.status, 201);
  const updated = await request(
    `/sf_quotes?id=eq.${quote.data[0].id}`,
    "editor",
    { status: "issued" },
    "PATCH",
  );
  assert.equal(updated.data[0].status, "issued");
  const audit = await client.query(
    "select count(*)::int n from sf_private.audit_events where entity in ('sf_samples','sf_quotes')",
  );
  assert.equal(audit.rows[0].n, 4);
});
test("supplier HTTP contract: concurrent replay, scoped evidence, stale updates and denied writes", async () => {
  const body = {
    p_request_id: randomUUID(),
    p_payload: {
      company: "HTTP SYNTHETIC SUPPLIER",
      country: "Nigeria",
      contact_name: "HTTP test",
      email: "supplier@example.invalid",
      supplier_type: "aggregator",
      sourcing_locations: "TEST ONLY",
      source: "test",
      next_action: "Request evidence",
      next_action_at: "2027-01-10",
      contact_permission: "application_follow_up",
    },
  };
  const retries = await Promise.all([
    request("/rpc/sf_create_supplier", "editor", body),
    request("/rpc/sf_create_supplier", "editor", body),
  ]);
  assert.equal(retries[0].status, 200);
  assert.equal(retries[1].data, retries[0].data);
  const supplier = retries[0].data;
  assert.equal(
    (
      await request("/rpc/sf_create_supplier", "viewer", {
        ...body,
        p_request_id: randomUUID(),
      })
    ).status,
    403,
  );
  const lookup = await request(
    "/rpc/sf_find_supplier_organisations",
    "editor",
    { p_search: "HTTP SYNTHETIC SUPPLIER" },
  );
  assert.equal(lookup.status, 200);
  assert.equal(lookup.data[0].supplier_id, supplier);
  const offer = {
    p_id: randomUUID(),
    p_supplier_id: supplier,
    p_version: 0,
    p_payload: {
      lot_reference: "HTTP-LOT-A",
      commodity: "Dried hibiscus flowers",
      quantity_unit: "tonne",
      available_quantity: 2,
      capacity_quantity: 20,
      capacity_period: "month",
    },
  };
  assert.equal(
    (await request("/rpc/sf_save_supplier_offer", "editor", offer)).status,
    200,
  );
  const competing = await Promise.all([
    request("/rpc/sf_save_supplier_offer", "editor", {
      ...offer,
      p_version: 1,
      p_payload: { ...offer.p_payload, available_quantity: 1 },
    }),
    request("/rpc/sf_save_supplier_offer", "editor", {
      ...offer,
      p_version: 1,
      p_payload: { ...offer.p_payload, available_quantity: 3 },
    }),
  ]);
  assert.deepEqual(competing.map((x) => x.status).sort(), [200, 409]);
  assert.equal(competing.find(x=>x.status===409).data.code,"PT409");
  const proof = {
    p_id: randomUUID(),
    p_supplier_id: supplier,
    p_version: 0,
    p_payload: {
      assertion: "Synthetic identity check",
      evidence_level: "document_seen",
      source_reference: "TEST reference",
      checked_on: new Date().toISOString().slice(0, 10),
      outcome: "supported",
      limits: "Identity only",
    },
  };
  assert.equal(
    (await request("/rpc/sf_save_supplier_evidence", "editor", proof)).status,
    200,
  );
  const review = {
    p_id: supplier,
    p_version: 1,
    p_payload: {
      status: "qualified",
      qualification_scope: "Identity only",
      qualification_evidence_id: proof.p_id,
      next_action: "Verify a lot",
      next_action_at: "2027-01-10",
    },
  };
  assert.equal(
    (await request("/rpc/sf_review_supplier", "editor", review)).status,
    204,
  );
  assert.equal(
    (await request(`/sf_supplier_directory?id=eq.${supplier}`, "viewer"))
      .data[0].effective_status,
    "qualified",
  );
  assert.equal(
    (
      await request("/rpc/sf_save_supplier_evidence", "editor", {
        ...proof,
        p_version: 1,
        p_payload: { ...proof.p_payload, outcome: "contradicted" },
      })
    ).status,
    200,
  );
  assert.equal(
    (await request(`/sf_supplier_directory?id=eq.${supplier}`, "viewer"))
      .data[0].effective_status,
    "review_required",
  );
  assert.equal((await request("/sf_supplier_directory")).status, 401);
  assert.deepEqual(
    (await request("/sf_supplier_directory", "outsider")).data,
    [],
  );
  assert.equal(
    (
      await request(
        `/sf_supplier_offers?id=eq.${offer.p_id}`,
        "editor",
        { available_quantity: 1000 },
        "PATCH",
      )
    ).status,
    403,
  );
  assert.equal(
    (await request("/rpc/sf_save_supplier_evidence", "viewer", proof)).status,
    403,
  );
  const history = await request(
    `/sf_supplier_history?supplier_id=eq.${supplier}`,
    "viewer",
  );
  assert.ok(history.data.length >= 6);
});
test("buyer requirements concurrent first save, stale follow-up and private history", async () => {
  const q=(await request('/sf_enquiries?id=eq.'+enquiry,'editor')).data[0];
  const body={p_enquiry_id:enquiry,p_enquiry_version:q.version,p_version:0,p_details:{quantity:'2',quantity_unit:'tonne',mandatory_specification:'Synthetic buyer specification'},p_source_reference:'TEST ONLY: written buyer brief',p_checked_on:'2026-12-09',p_next_action:'Test reviewer: clarify destination',p_next_action_at:'2027-01-10T12:00:00Z'};
  const results=await Promise.all([request('/rpc/sf_save_buyer_requirement','editor',body),request('/rpc/sf_save_buyer_requirement','editor',body)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(results.find(r=>r.status===409).data.code,'PT409');
  const rows=await request('/sf_buyer_requirements','viewer');
  assert.equal(rows.data.length,1);assert.equal(rows.data[0].details.quantity_unit,'tonne');
  assert.equal((await request('/sf_buyer_requirement_history','viewer')).data.length,1);
  const current=(await request('/sf_enquiries?id=eq.'+enquiry,'editor')).data[0];
  assert.equal(current.quantity,payload.quantity);assert.equal(current.version,q.version+1);
  for(const role of ['viewer','outsider','service',undefined]) {
    const denied=await request('/rpc/sf_save_buyer_requirement',role,{...body,p_version:1,p_enquiry_version:current.version});
    assert.equal(denied.data.code,'42501');
  }
  assert.equal((await request('/sf_buyer_requirements','outsider')).data.length,0);
  for(const table of ['sf_buyer_requirements','sf_buyer_requirement_history'])
    assert.equal((await request('/'+table, 'editor', {}, 'DELETE')).data.code,'42501');
});
test("revocation blocks a still-valid JWT on subsequent HTTP requests", async () => {
  await client.query(
    "update sf_private.staff set active=false where user_id=$1",
    [users.editor],
  );
  assert.deepEqual(
    (await request("/sf_enquiries?select=id", "editor")).data,
    [],
  );
  assert.equal((await request("/rpc/sf_access_role", "editor", {})).data, null);
  assert.deepEqual(
    (await request("/sf_supplier_directory", "editor")).data,
    [],
  );
  assert.equal(
    (
      await request("/rpc/sf_create_enquiry", "editor", {
        p_request_id: randomUUID(),
        p_payload: payload,
      })
    ).status,
    403,
  );
});

test('supplier application relay retries, private queue, phone conversion and optimistic HTTP conflicts', async()=>{
  await client.query('update sf_private.staff set active=true where user_id=$1',[users.editor]);
  try {
    const p={company:'HTTP SYNTHETIC PHONE APPLICATION',country:'Nigeria',contact_name:'Test contact',contact_role:'Owner',email:'',telephone:'+2348000000000',supplier_type:'aggregator',sourcing_locations:'Test only',commodity:'Dried hibiscus flowers',quantity:'To confirm',availability:'To confirm',source:'supplier-website',utm:{utm_source:'http-fixture'},contact_permission:'application_follow_up',privacy_version:'2026-12-09'};
    const body={p_request_id:randomUUID(),p_payload:p};
    const retries=await Promise.all([request('/rpc/sf_submit_supplier_application','service',body),request('/rpc/sf_submit_supplier_application','service',body)]);
    for(const r of retries){assert.equal(r.status,200);assert.equal(r.data,body.p_request_id);}
    assert.equal((await request('/rpc/sf_submit_supplier_application','service',{...body,p_payload:{...p,quantity:'changed'}})).status,409);
    assert.equal((await request('/sf_supplier_applications?select=id')).status,401);
    assert.equal((await request('/sf_supplier_applications?select=id','service')).status,403);
    assert.deepEqual((await request('/sf_supplier_applications?select=id','outsider')).data,[]);
    const rows=await request('/sf_supplier_applications?select=*','editor');assert.equal(rows.status,200);assert.equal(rows.data.length,1);const a=rows.data[0];
    const change={p_id:a.id,p_version:1,p_status:'contacting',p_note:'TEST ONLY checked identity/contact',p_next_action:'Request evidence',p_next_action_at:'2027-01-10T12:00:00Z'};
    assert.equal((await request('/rpc/sf_review_supplier_application','viewer',change)).status,403);
    const edits=await Promise.all([request('/rpc/sf_review_supplier_application','editor',change),request('/rpc/sf_review_supplier_application','editor',change)]);assert.deepEqual(edits.map(r=>r.status).sort(),[204,409]);
    const converted=await request('/rpc/sf_convert_supplier_application','editor',{p_id:a.id,p_version:2,p_organisation_id:null,p_note:'TEST ONLY contacted',p_next_action:'Request evidence',p_next_action_at:'2027-01-10T12:00:00Z'});assert.equal(converted.status,200);
    const supplier=(await request(`/sf_supplier_directory?id=eq.${converted.data}`,'editor')).data[0];assert.equal(supplier.business_email,null);assert.equal(supplier.status,'submitted');
    assert.equal((await request('/sf_supplier_application_history?select=id','viewer')).data.length,3);
  } finally {await client.query('update sf_private.staff set active=false where user_id=$1',[users.editor]);}
});
