// Fixed Foods project, one reviewed migration and rolled-back staff policy rehearsal.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import {commissionBuyer} from "./buyer-commissioning-core.mjs";
const env = process.env,
  project = "fpseihhfrkhpbmpahqgm";
const migration = "20261210140000_buyer_applications";
const expected =
  "c1a39430aba23dd667b2be8813586e4fc696c4454d4cf2dead674ba6426d22fc";
let client;
try {
  assert.equal(env.GITHUB_REPOSITORY, "bienosie/staurus-foods");
  assert.equal(env.GITHUB_REF, "refs/heads/feature/phase-2-buyer-crm");
  assert.equal(env.FOODS_REPOSITORY_PUBLIC, "true");
  assert.match(env.GITHUB_RUN_ID || "", /^\d+$/);
  assert.ok(env.FOODS_BACKUP_DATABASE_PASSWORD);
  assert.equal(env.FOODS_BUYER_COMMISSION, "true");
  assert.match(env.GITHUB_SHA || "", /^[0-9a-f]{40}$/);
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
    application_name: "foods-buyer-staging",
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
  const result=await commissionBuyer(client,{sql,digest:expected,ownerId:owner[0].user_id,label:env.GITHUB_RUN_ID});
  console.log(JSON.stringify({project_ref:project,source_commit:env.GITHUB_SHA,sha256:expected,migration_applied:true,...result}));
} catch(error) {
  console.error('Foods buyer commissioning failed: '+(error.code||error.name));process.exitCode=1;
} finally {await client?.end();}
