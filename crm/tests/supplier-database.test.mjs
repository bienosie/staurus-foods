import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
const users = {
  editor: "00000000-0000-4000-8000-000000000001",
  viewer: "00000000-0000-4000-8000-000000000002",
  outsider: "00000000-0000-4000-8000-000000000003",
};
const today = new Date().toISOString().slice(0, 10);
const payload = {
  company: "SYNTHETIC HIBISCUS SUPPLIER",
  country: "Nigeria",
  contact_name: "Synthetic contact",
  email: "supplier@example.invalid",
  telephone: "",
  supplier_type: "aggregator",
  sourcing_locations: "TEST ONLY location",
  handling_notes: "Storage not inspected",
  source: "synthetic test",
  next_action: "Request lot specification",
  next_action_at: "2027-01-10T12:00:00Z",
  contact_permission: "application_follow_up",
};
const offer = {
  lot_reference: "TEST-LOT-A",
  commodity: "Dried hibiscus flowers",
  quantity_unit: "tonne",
  available_quantity: 2,
  capacity_quantity: 20,
  capacity_period: "month",
  status: "indicative",
};
const evidence = {
  assertion: "TEST ONLY: identity document inspected",
  evidence_level: "document_seen",
  source_reference: "Private test reference, no document upload",
  checked_on: today,
  outcome: "supported",
  limits: "Identity only. Does not establish lot quality.",
};
async function identity(name) {
  await db.exec("reset role");
  await db.query(
    "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",
    [users[name] || "", name === "service" ? "service_role" : "authenticated"],
  );
  await db.exec(
    `set role ${name === "anon" ? "anon" : name === "service" ? "service_role" : "authenticated"}`,
  );
}
async function create(body = payload, id = crypto.randomUUID()) {
  return (
    await db.query("select public.sf_create_supplier($1,$2) id", [id, body])
  ).rows[0].id;
}
async function save(kind, parent, body, id = crypto.randomUUID(), version = 0) {
  return (
    await db.query(`select public.sf_save_supplier_${kind}($1,$2,$3,$4) id`, [
      id,
      parent,
      version,
      body,
    ])
  ).rows[0].id;
}
async function review(id, version, body = {}) {
  return db.query("select public.sf_review_supplier($1,$2,$3)", [
    id,
    version,
    {
      status: "under_review",
      next_action: "Follow up evidence",
      next_action_at: "2027-01-20",
      ...body,
    },
  ]);
}
async function row(table, id) {
  return (await db.query(`select * from public.${table} where id=$1`, [id]))
    .rows[0];
}
let supplier, lot, proof;
before(async () => {
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
grant usage on schema auth,public to anon,authenticated,service_role;
grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;`);
  for (const path of [
    "../database/001_buyer_crm.sql",
    "../../supabase/migrations/20261119063327_add_shea_butter.sql",
    "../../supabase/migrations/20261209070000_supplier_desk.sql",
    "../../supabase/migrations/20261209165051_supplier_applications.sql",
  ])
    await db.exec(await readFile(new URL(path, import.meta.url), "utf8"));
  for (const [role, id] of Object.entries(users)) {
    await db.query("insert into auth.users values($1)", [id]);
    if (role !== "outsider")
      await db.query("insert into sf_private.staff values($1,$2,true)", [
        id,
        role,
      ]);
  }
});
after(() => db.close());
test("S01: request retries once; changed payload and invalid intake roll back", async () => {
  await identity("editor");
  const request = crypto.randomUUID();
  supplier = await create(payload, request);
  assert.equal(await create(payload, request), supplier);
  await assert.rejects(create({ ...payload, company: "DIFFERENT" }, request), {
    code: "22023",
  });
  await assert.rejects(
    create({ ...payload, company: "ROLLBACK TEST", next_action_at: null }),
    { code: "23502" },
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.sf_organisations where legal_name='ROLLBACK TEST'",
      )
    ).rows[0].n,
    0,
  );
  assert.equal((await row("sf_suppliers", supplier)).status, "submitted");
});
test("S02: deliberate identity linking, shared email and dual buyer/supplier roles", async () => {
  await identity("editor");
  await assert.rejects(create(), { code: "23505" });
  const other = await create({
    ...payload,
    company: "SECOND SYNTHETIC COMPANY",
  });
  assert.notEqual(
    (await row("sf_suppliers", other)).organisation_id,
    (await row("sf_suppliers", supplier)).organisation_id,
  );
  const buyer = {
    company: "EXISTING SYNTHETIC BUYER",
    company_country: "Nigeria",
    name: payload.contact_name,
    email: payload.email,
    commodity: "Dried hibiscus flowers",
    quantity: "1 tonne",
    requirements: "TEST",
    destination: "TEST",
    privacy_confirmation: "Accepted",
  };
  await db.query("select public.sf_create_enquiry($1,$2)", [
    crypto.randomUUID(),
    buyer,
  ]);
  const org = (
    await db.query(
      "select * from public.sf_organisations where legal_name=$1",
      [buyer.company],
    )
  ).rows[0];
  await assert.rejects(create({ ...payload, company: buyer.company }), {
    code: "23505",
  });
  await assert.rejects(
    create({
      ...payload,
      company: buyer.company,
      organisation_id: org.id,
      contact_name: "different contact",
    }),
    { code: "22023" },
  );
  await create({ ...payload, company: buyer.company, organisation_id: org.id });
  assert.deepEqual(
    (
      await db.query(
        "select role from public.sf_party_roles where organisation_id=$1 order by role",
        [org.id],
      )
    ).rows.map((r) => r.role),
    ["buyer", "supplier"],
  );
});
test("S03/S05: multiple lots, stock separate from capacity, price and availability constraints", async () => {
  lot = await save("offer", supplier, offer);
  await save("offer", supplier, {
    ...offer,
    lot_reference: "TEST-LOT-B",
    available_quantity: null,
  });
  const a = await row("sf_supplier_offers", lot);
  assert.equal(Number(a.available_quantity), 2);
  assert.equal(Number(a.capacity_quantity), 20);
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.sf_supplier_offers where supplier_id=$1",
        [supplier],
      )
    ).rows[0].n,
    2,
  );
  await assert.rejects(
    save("offer", supplier, {
      ...offer,
      lot_reference: "BAD-PRICE",
      price: 100,
    }),
    { code: "23514" },
  );
  await assert.rejects(
    save("offer", supplier, {
      ...offer,
      lot_reference: "BAD-STOCK",
      status: "available",
      available_quantity: null,
    }),
    { code: "23514" },
  );
  await assert.rejects(
    save("offer", supplier, { ...offer, lot_reference: "FORGED", version: 5 }),
    { code: "22023" },
  );
});
test("S03/S04: scoped qualification requires current evidence; edits and expiry invalidate it", async () => {
  const self = await save("evidence", supplier, {
    ...evidence,
    evidence_level: "self_declared",
  });
  await assert.rejects(
    review(supplier, 1, {
      status: "qualified",
      qualification_scope: "Identity only",
      qualification_evidence_id: self,
    }),
    { code: "22023" },
  );
  const lotProof = await save("evidence", supplier, {
    ...evidence,
    offer_id: lot,
  });
  await assert.rejects(
    review(supplier, 1, {
      status: "qualified",
      qualification_scope: "Identity only",
      qualification_evidence_id: lotProof,
    }),
    { code: "22023" },
  );
  proof = await save("evidence", supplier, evidence);
  await review(supplier, 1, {
    status: "qualified",
    qualification_scope: "Identity only",
    qualification_evidence_id: proof,
  });
  assert.equal(
    (await row("sf_supplier_directory", supplier)).effective_status,
    "qualified",
  );
  await save(
    "evidence",
    supplier,
    { ...evidence, outcome: "contradicted" },
    proof,
    1,
  );
  assert.equal(
    (await row("sf_supplier_directory", supplier)).effective_status,
    "review_required",
  );
  await save(
    "evidence",
    supplier,
    { ...evidence, expires_on: "2020-01-01" },
    proof,
    2,
  );
  await assert.rejects(
    review(supplier, 2, {
      status: "qualified",
      qualification_scope: "Identity only",
      qualification_evidence_id: proof,
    }),
    { code: "22023" },
  );
  await review(supplier, 2, { status: "suspended" });
  assert.equal(
    (await row("sf_supplier_directory", supplier)).effective_status,
    "suspended",
  );
  assert.equal((await row("sf_supplier_offers", lot)).status, "indicative");
});
test("S18: stale writes fail, snapshots retain facts and evidence cannot cross suppliers", async () => {
  await assert.rejects(review(supplier, 1), { code: "PT409" });
  await save("offer", supplier, { ...offer, available_quantity: 1 }, lot, 1);
  await assert.rejects(
    save("offer", supplier, { ...offer, available_quantity: 999 }, lot, 1),
    { code: "PT409" },
  );
  await assert.rejects(save("evidence", supplier, evidence, proof, 1), {
    code: "PT409",
  });
  const history = (
    await db.query(
      "select * from public.sf_supplier_history where entity_id=$1 order by version",
      [lot],
    )
  ).rows;
  assert.deepEqual(
    history.map((r) => Number(r.snapshot.available_quantity)),
    [2, 1],
  );
  assert.equal(history[0].actor_id, users.editor);
  const other = await create({
    ...payload,
    company: "THIRD SYNTHETIC COMPANY",
  });
  await assert.rejects(
    save("evidence", other, { ...evidence, offer_id: lot }),
    { code: "23503" },
  );
});
test("S17: anonymous, outsider, viewer, service and disabled staff denied; direct writes and audit forgery blocked", async () => {
  for (const name of ["anon", "outsider", "viewer", "service"]) {
    await identity(name);
    await assert.rejects(create({ ...payload, company: "DENIED" }), {
      code: "42501",
    });
    await assert.rejects(review(supplier, 3), { code: "42501" });
    await assert.rejects(save("offer", supplier, offer), { code: "42501" });
    await assert.rejects(save("evidence", supplier, evidence), {
      code: "42501",
    });
    if (name === "anon")
      await assert.rejects(
        db.query("select * from public.sf_supplier_directory"),
        { code: "42501" },
      );
    else if (name === "outsider")
      assert.equal(
        (await db.query("select * from public.sf_supplier_directory")).rows
          .length,
        0,
      );
    else if (name === "viewer")
      assert.ok(
        (await db.query("select * from public.sf_supplier_directory")).rows
          .length > 0,
      );
  }
  await identity("editor");
  for (const table of [
    "sf_suppliers",
    "sf_supplier_offers",
    "sf_supplier_evidence",
    "sf_supplier_history",
    "sf_party_roles",
  ])
    await assert.rejects(db.exec(`delete from public.${table}`), {
      code: "42501",
    });
  await assert.rejects(
    db.exec("update public.sf_suppliers set status='qualified'"),
    { code: "42501" },
  );
  await assert.rejects(
    db.exec("update public.sf_supplier_offers set available_quantity=999"),
    { code: "42501" },
  );
  await assert.rejects(
    db.exec("update public.sf_supplier_evidence set outcome='supported'"),
    { code: "42501" },
  );
  await assert.rejects(db.exec("select * from sf_private.supplier_requests"), {
    code: "42501",
  });
  await db.exec("reset role");
  const audit = (
    await db.query(
      "select * from sf_private.audit_events where entity='sf_suppliers'",
    )
  ).rows;
  assert.ok(audit.length);
  assert.ok(!JSON.stringify(audit).includes(payload.email));
  await db.query("update sf_private.staff set active=false where user_id=$1", [
    users.editor,
  ]);
  await identity("editor");
  assert.equal(
    (await db.query("select * from public.sf_supplier_directory")).rows.length,
    0,
  );
  await assert.rejects(review(supplier, 3), { code: "42501" });
});
