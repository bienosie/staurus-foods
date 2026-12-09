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
export const application = {
  company: "SYNTHETIC PHONE SUPPLIER",
  country: "Nigeria",
  contact_name: "Test contact",
  contact_role: "Owner",
  email: "",
  telephone: "+2348000000000",
  supplier_type: "aggregator",
  sourcing_locations: "Test state",
  commodity: "Dried hibiscus flowers",
  quantity: "2 tonnes capacity, stock to confirm",
  availability: "To confirm",
  source: "supplier-website",
  utm: { utm_source: "synthetic", utm_campaign: "test-only" },
  contact_permission: "application_follow_up",
  privacy_version: "2026-12-09",
};
async function identity(name) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    users[name] || "",
  ]);
  await db.exec(
    `set role ${name === "service" ? "service_role" : name === "anon" ? "anon" : "authenticated"}`,
  );
}
const submit = (body = application, id = crypto.randomUUID()) =>
  db.query("select public.sf_submit_supplier_application($1,$2) id", [
    id,
    body,
  ]);
const review = (id, version, status = "contacting") =>
  db.query("select public.sf_review_supplier_application($1,$2,$3,$4,$5,$6)", [
    id,
    version,
    status,
    "TEST ONLY: identity and contact discussion",
    "Request lot information",
    "2027-01-10",
  ]);
const convert = (id, version) =>
  db.query(
    "select public.sf_convert_supplier_application($1,$2,null,$3,$4,$5) id",
    [
      id,
      version,
      "TEST ONLY: contact and identity checked",
      "Request lot evidence",
      "2027-01-12",
    ],
  );
let appId, supplier;
before(async () => {
  await db.exec(
    `create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;grant usage on schema auth,public to anon,authenticated,service_role;grant execute on function auth.uid(),auth.role() to anon,authenticated,service_role;`,
  );
  for (const file of [
    "../database/001_buyer_crm.sql",
    "../../supabase/migrations/20261119063327_add_shea_butter.sql",
    "../../supabase/migrations/20261209070000_supplier_desk.sql",
    "../../supabase/migrations/20261209165051_supplier_applications.sql",
  ])
    await db.exec(await readFile(new URL(file, import.meta.url), "utf8"));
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
test("phone-only intake is private, idempotent and preserves original source without creating suppliers", async () => {
  await identity("service");
  const request = crypto.randomUUID();
  assert.equal((await submit(application, request)).rows[0].id, request);
  assert.equal((await submit(application, request)).rows[0].id, request);
  await assert.rejects(
    submit({ ...application, quantity: "CHANGED" }, request),
    { code: "PT409" },
  );
  await assert.rejects(
    db.query("select * from public.sf_supplier_applications"),
    { code: "42501" },
  );
  await identity("editor");
  const rows = (await db.query("select * from public.sf_supplier_applications"))
    .rows;
  assert.equal(rows.length, 1);
  appId = rows[0].id;
  assert.deepEqual(rows[0].payload, application);
  assert.equal(rows[0].status, "submitted");
  assert.equal(
    (await db.query("select * from public.sf_suppliers")).rows.length,
    0,
  );
});
test("invalid, fabricated permission, invalid contacts and forged status never reach the queue", async () => {
  await identity("service");
  for (const bad of [
    { email: "", telephone: "" },
    { telephone: "08000000000" },
    { email: "not-an-email" },
    { status: "qualified" },
    { contact_permission: "marketing" },
    { source: "manual" },
    { utm: { token: "x" } },
    { company: null },
    { availability: "" },
  ])
    await assert.rejects(submit({ ...application, ...bad }), { code: "22023" });
});
test("manual review, phone-only conversion and stale protection never qualify or invent stock", async () => {
  await identity("editor");
  await assert.rejects(convert(appId, 1), { code: "PT409" });
  await review(appId, 1);
  await assert.rejects(review(appId, 1), { code: "PT409" });
  supplier = (await convert(appId, 2)).rows[0].id;
  await assert.rejects(convert(appId, 2), { code: "PT409" });
  const row = (
    await db.query("select * from public.sf_supplier_directory where id=$1", [
      supplier,
    ])
  ).rows[0];
  assert.equal(row.business_email, null);
  assert.equal(row.telephone, application.telephone);
  assert.equal(row.status, "submitted");
  assert.equal(row.effective_status, "submitted");
  assert.equal(
    (await db.query("select * from public.sf_supplier_offers")).rows.length,
    0,
  );
  const history = (
    await db.query(
      "select * from public.sf_supplier_application_history order by version",
    )
  ).rows;
  assert.deepEqual(
    history.map((x) => x.snapshot.status),
    ["submitted", "contacting", "converted"],
  );
  assert.equal(history[0].actor_id, null);
  assert.equal(history[2].actor_id, users.editor);
  assert.deepEqual(history[2].snapshot.payload, application);
});
test("no public reads, no forged reviews, viewers read only and revoked access clears", async () => {
  for (const role of ["anon", "outsider", "viewer", "service"]) {
    await identity(role);
    await assert.rejects(review(appId, 3), { code: "42501" });
    await assert.rejects(convert(appId, 3), { code: "42501" });
    if (role !== "service") await assert.rejects(submit(), { code: "42501" });
    for (const table of [
      "sf_supplier_applications",
      "sf_supplier_application_history",
    ]) {
      await assert.rejects(db.exec(`delete from public.${table}`), {
        code: "42501",
      });
      if (["anon", "service"].includes(role))
        await assert.rejects(db.exec(`select * from public.${table}`), {
          code: "42501",
        });
      else
        assert.equal(
          (await db.query(`select * from public.${table}`)).rows.length,
          role === "viewer" ? (table.endsWith("history") ? 3 : 1) : 0,
        );
    }
  }
  await db.exec("reset role");
  await db.query("update sf_private.staff set active=false where user_id=$1", [
    users.editor,
  ]);
  await identity("editor");
  assert.equal(
    (await db.query("select * from public.sf_supplier_applications")).rows
      .length,
    0,
  );
  await assert.rejects(review(appId, 3), { code: "42501" });
});
