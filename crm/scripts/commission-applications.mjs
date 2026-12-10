// Fixed Foods project, one reviewed migration and rolled-back staff policy rehearsal.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
const env = process.env,
  project = "fpseihhfrkhpbmpahqgm";
const migration = "20261209165051_supplier_applications";
const expected =
  "b59224ed6b1368c59e4a6e3c830455bc2a2c136f35e1760a235206876918ee68";
let client;
async function denied(sql, params, code = "42501") {
  await client.query("savepoint denied_check");
  let observed;
  try {
    await client.query(sql, params);
  } catch (e) {
    observed = e.code;
  }
  await client.query("rollback to savepoint denied_check");
  assert.equal(observed, code);
}
try {
  assert.equal(env.GITHUB_REPOSITORY, "bienosie/staurus-foods");
  assert.equal(env.GITHUB_REF, "refs/heads/feature/phase-2-buyer-crm");
  assert.equal(env.FOODS_REPOSITORY_PUBLIC, "true");
  assert.match(env.GITHUB_RUN_ID || "", /^\d+$/);
  assert.ok(env.FOODS_BACKUP_DATABASE_PASSWORD);
  const sql = await readFile(
    new URL(`../../supabase/migrations/${migration}.sql`, import.meta.url),
    "utf8",
  );
  assert.equal(createHash("sha256").update(sql).digest("hex"), expected);
  const receipt = JSON.parse(
    await readFile(
      env.FOODS_BACKUP_OUTPUT_DIR + "/migration-backup-receipt.json",
      "utf8",
    ),
  );
  assert.equal(receipt.project_ref, project);
  assert.equal(receipt.run_id, env.GITHUB_RUN_ID);
  assert.equal(receipt.source_commit, env.GITHUB_SHA);
  assert.equal(receipt.remote_checksum_verified, true);
  assert.equal(receipt.backup_created, true);
  assert.equal(receipt.purpose, "before-supplier-migration");
  assert.equal(
    receipt.recipient_fingerprint,
    "41672C047BD7DA3671AFFEEECDB141BA8F4E306E",
  );
  const stamp = receipt.created_at_utc;
  assert.match(stamp, /^\d{8}T\d{6}Z$/);
  const time = Date.parse(
    `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(9, 11)}:${stamp.slice(11, 13)}:${stamp.slice(13, 15)}Z`,
  );
  assert.ok(
    Date.now() - time >= 0 && Date.now() - time < 15 * 60 * 1000,
    "Fresh backup required",
  );
  client = new pg.Client({
    host: "aws-1-eu-west-2.pooler.supabase.com",
    port: 5432,
    user: "postgres." + project,
    database: "postgres",
    password: env.FOODS_BACKUP_DATABASE_PASSWORD,
    ssl: {
      ca: await readFile(
        new URL("../config/supabase-root.crt", import.meta.url),
        "utf8",
      ),
      rejectUnauthorized: true,
    },
    application_name: "foods-application-staging",
    connectionTimeoutMillis: 15000,
    statement_timeout: 30000,
    query_timeout: 45000,
  });
  await client.connect();
  const baseline = (
    await client.query(
      "select current_user, current_setting('server_version_num')::int as version,to_regclass('public.sf_enquiries')::text as buyer_table",
    )
  ).rows[0];
  assert.equal(baseline.current_user, "postgres");
  assert.ok(baseline.version >= 170000 && baseline.version < 180000);
  assert.equal(baseline.buyer_table, "sf_enquiries");
  const owner = (
    await client.query(
      "select s.user_id,s.role,s.active from sf_private.staff s join auth.users u on u.id=s.user_id where lower(u.email)='info@staurusfoods.com'",
    )
  ).rows;
  assert.equal(owner.length, 1);
  assert.equal(owner[0].role, "admin");
  assert.equal(owner[0].active, true);
  const buyerCount = (
    await client.query("select count(*)::int n from public.sf_enquiries")
  ).rows[0].n;
  await client.query("begin");
  try {
    await client.query("set local lock_timeout='10s'");
    await client.query("select pg_advisory_xact_lock(20261209,70000)");
    await client.query(
      "create table if not exists sf_private.build_migrations(name text primary key,sha256 text not null,applied_at timestamptz not null default now())",
    );
    await client.query(
      "alter table sf_private.build_migrations enable row level security; revoke all on sf_private.build_migrations from public,anon,authenticated,service_role",
    );
    const old = (
      await client.query(
        "select sha256 from sf_private.build_migrations where name=$1",
        [migration],
      )
    ).rows;
    if (old.length) assert.equal(old[0].sha256, expected);
    else {
      assert.equal(
        (
          await client.query(
            "select to_regclass('public.sf_supplier_applications')::text as name",
          )
        ).rows[0].name,
        null,
        "Unexpected pre-existing application schema",
      );
      await client.query(
        sql.replace(/^begin;\s*$/m, "").replace(/^commit;\s*$/m, ""),
      );
      await client.query(
        "insert into sf_private.build_migrations(name,sha256) values($1,$2)",
        [migration, expected],
      );
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
  const tables = [
    "sf_supplier_applications",
    "sf_supplier_application_history",
  ];
  const controls = (
    await client.query(
      "select c.relname,c.relrowsecurity,has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') anon_access,has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') relay_access,has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') staff_write from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=any($1)",
      [tables],
    )
  ).rows;
  assert.equal(controls.length, 2);
  for (const c of controls) {
    assert.equal(c.relrowsecurity, true);
    assert.equal(c.anon_access, false);
    assert.equal(c.relay_access, false);
    assert.equal(c.staff_write, false);
  }
  const initial = (
    await client.query(
      "select (select count(*) from public.sf_suppliers)::int suppliers,(select count(*) from public.sf_supplier_applications)::int applications",
    )
  ).rows[0];
  await client.query("begin");
  try {
    await client.query(
      "select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub','',true)",
      [JSON.stringify({ role: "service_role" })],
    );
    await client.query("set local role service_role");
    const request = randomUUID(),
      payload = {
        company: "SYNTHETIC ROLLED BACK APPLICATION " + env.GITHUB_RUN_ID,
        country: "Nigeria",
        contact_name: "Synthetic contact",
        contact_role: "Owner",
        email: "",
        telephone: "+2348000000000",
        supplier_type: "aggregator",
        sourcing_locations: "TEST ONLY",
        commodity: "Dried hibiscus flowers",
        quantity: "Unconfirmed",
        availability: "Unconfirmed",
        source: "supplier-website",
        utm: { utm_source: "rolled-back-hosted-check" },
        contact_permission: "application_follow_up",
        privacy_version: "2026-12-09",
      };
    assert.equal(
      (
        await client.query(
          "select public.sf_submit_supplier_application($1,$2) id",
          [request, payload],
        )
      ).rows[0].id,
      request,
    );
    assert.equal(
      (
        await client.query(
          "select public.sf_submit_supplier_application($1,$2) id",
          [request, payload],
        )
      ).rows[0].id,
      request,
    );
    await denied(
      "select public.sf_submit_supplier_application($1,$2)",
      [request, { ...payload, quantity: "Changed" }],
      "PT409",
    );
    await denied("select * from public.sf_supplier_applications");
    await client.query("reset role");
    await client.query(
      "select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",
      [
        JSON.stringify({ role: "authenticated", sub: owner[0].user_id }),
        owner[0].user_id,
      ],
    );
    await client.query("set local role authenticated");
    const a = (
      await client.query(
        "select * from public.sf_supplier_applications where request_id=$1",
        [request],
      )
    ).rows[0];
    assert.equal(a.status, "submitted");
    assert.deepEqual(a.payload, payload);
    await client.query(
      "select public.sf_review_supplier_application($1,1,'contacting','SYNTHETIC contact and identity check','TEST ONLY follow up','2027-01-10')",
      [a.id],
    );
    await denied(
      "select public.sf_review_supplier_application($1,1,'closed','Stale test','Test','2027-01-10')",
      [a.id],
      "PT409",
    );
    const id = (
      await client.query(
        "select public.sf_convert_supplier_application($1,2,null,'SYNTHETIC identity check','TEST ONLY evidence follow-up','2027-01-10') id",
        [a.id],
      )
    ).rows[0].id;
    const s = (
      await client.query(
        "select business_email,telephone,effective_status from public.sf_supplier_directory where id=$1",
        [id],
      )
    ).rows[0];
    assert.deepEqual(s, {
      business_email: null,
      telephone: payload.telephone,
      effective_status: "submitted",
    });
    assert.equal(
      (
        await client.query(
          "select count(*)::int n from public.sf_supplier_offers where supplier_id=$1",
          [id],
        )
      ).rows[0].n,
      0,
    );
    await client.query("reset role");
    await client.query(
      "update sf_private.staff set role='viewer' where user_id=$1",
      [owner[0].user_id],
    );
    await client.query("set local role authenticated");
    assert.equal(
      (
        await client.query(
          "select count(*)::int n from public.sf_supplier_application_history where application_id=$1",
          [a.id],
        )
      ).rows[0].n,
      3,
    );
    await denied(
      "select public.sf_review_supplier_application($1,3,'closed','Denied','Test','2027-01-10')",
      [a.id],
    );
    await client.query("reset role");
    await client.query(
      "update sf_private.staff set active=false where user_id=$1",
      [owner[0].user_id],
    );
    await client.query("set local role authenticated");
    assert.equal(
      (
        await client.query(
          "select count(*)::int n from public.sf_supplier_applications",
        )
      ).rows[0].n,
      0,
    );
    await denied(
      "select public.sf_review_supplier_application($1,3,'closed','Denied','Test','2027-01-10')",
      [a.id],
    );
  } finally {
    await client.query("rollback");
  }
  assert.deepEqual(
    (
      await client.query(
        "select role,active from sf_private.staff where user_id=$1",
        [owner[0].user_id],
      )
    ).rows[0],
    { role: "admin", active: true },
  );
  assert.deepEqual(
    (
      await client.query(
        "select (select count(*) from public.sf_suppliers)::int suppliers,(select count(*) from public.sf_supplier_applications)::int applications",
      )
    ).rows[0],
    initial,
  );
  assert.equal(
    (await client.query("select count(*)::int n from public.sf_enquiries"))
      .rows[0].n,
    buyerCount,
  );
  console.log(
    JSON.stringify({
      project_ref: project,
      migration,
      sha256: expected,
      migration_applied: true,
      rls_and_grants_verified: true,
      phone_only_conversion: true,
      duplicate_retry_verified: true,
      stale_writes_denied: true,
      viewer_and_disabled_checks: true,
      synthetic_rehearsal_rolled_back: true,
      owner_admin_preserved: true,
      buyer_and_supplier_counts_unchanged: true,
      actual_auth_session_tested: false,
      public_intake_enabled: false,
    }),
  );
} catch (error) {
  console.error(
    "Foods application commissioning failed: " + (error.code || error.name),
  );
  process.exitCode = 1;
} finally {
  await client?.end();
}
