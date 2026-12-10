// Fixed Foods project, one reviewed migration and rolled-back staff policy rehearsal.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
const env = process.env,
  project = "fpseihhfrkhpbmpahqgm";
const migration = "20261210080000_buyer_requirements";
const expected =
  "fc69361b1df100597742db279780d9e76fd7695e31c415e4720650c033292e0e";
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
    application_name: "foods-requirement-staging",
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
            "select to_regclass('public.sf_buyer_requirements')::text as name",
          )
        ).rows[0].name,
        null,
        "Unexpected pre-existing requirement schema",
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
  const tables=['sf_buyer_requirements','sf_buyer_requirement_history'];
  for(const table of tables) {
    const c=(await client.query("select relrowsecurity,has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') anon_access,has_table_privilege('service_role',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') service_access,has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE') staff_write from pg_class where oid=$1::regclass",['public.'+table])).rows[0];
    assert.deepEqual(c,{relrowsecurity:true,anon_access:false,service_access:false,staff_write:false});
  }
  const countSql="select (select count(*) from public.sf_enquiries)::int buyers,(select count(*) from public.sf_suppliers)::int suppliers,(select count(*) from public.sf_supplier_applications)::int applications,(select count(*) from public.sf_buyer_requirements)::int requirements,(select count(*) from public.sf_buyer_requirement_history)::int history";
  const initial=(await client.query(countSql)).rows[0];
  await client.query('begin');
  try {
    await client.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",[JSON.stringify({role:'authenticated',sub:owner[0].user_id}),owner[0].user_id]);
    await client.query('set local role authenticated');
    const id=(await client.query('select public.sf_create_enquiry($1,$2) id',[randomUUID(),{name:'Synthetic requirement check',company:'SYNTHETIC ROLLED BACK DEMAND '+env.GITHUB_RUN_ID,email:'requirement-check@example.invalid',commodity:'Dried hibiscus flowers',quantity:'To confirm',requirements:'Original synthetic enquiry',destination:'To confirm',privacy_confirmation:'Accepted'}])).rows[0].id;
    const saveSql='select public.sf_save_buyer_requirement($1,$2,$3,$4,$5,$6,$7,$8) id';
    const params=[id,1,0,{quantity:'2.5',quantity_unit:'tonne',mandatory_specification:'TEST ONLY: requires discussion'},'SYNTHETIC call record','2026-12-09','Test reviewer: establish specification','2027-01-10T12:00:00Z'];
    const requirement=(await client.query(saveSql,params)).rows[0].id;
    await denied(saveSql,params,'PT409');
    const q=(await client.query('select version,specification,status from public.sf_enquiries where id=$1',[id])).rows[0];
    assert.deepEqual(q,{version:2,specification:'Original synthetic enquiry',status:'new'});
    assert.equal((await client.query('select count(*)::int n from public.sf_buyer_requirement_history where requirement_id=$1',[requirement])).rows[0].n,1);
    await denied('delete from public.sf_buyer_requirements');
    await client.query('reset role');
    await client.query("update sf_private.staff set role='viewer' where user_id=$1",[owner[0].user_id]);
    await client.query('set local role authenticated');
    assert.equal((await client.query('select id from public.sf_buyer_requirements where id=$1',[requirement])).rows.length,1);
    await denied(saveSql,[id,2,1,...params.slice(3)]);
    await client.query('reset role');
    await client.query('update sf_private.staff set active=false where user_id=$1',[owner[0].user_id]);
    await client.query('set local role authenticated');
    assert.equal((await client.query('select id from public.sf_buyer_requirements')).rows.length,0);
    await denied(saveSql,[id,2,1,...params.slice(3)]);
  } finally {await client.query('rollback');}
  assert.deepEqual((await client.query('select role,active from sf_private.staff where user_id=$1',[owner[0].user_id])).rows[0],{role:'admin',active:true});
  assert.deepEqual((await client.query(countSql)).rows[0],initial);
  assert.equal(initial.buyers,buyerCount);
  console.log(JSON.stringify({project_ref:project,migration,sha256:expected,migration_applied:true,rls_and_grants_verified:true,original_enquiry_preserved:true,requirement_and_follow_up_atomic:true,stale_writes_denied:true,history_recorded:true,viewer_and_disabled_checks:true,synthetic_rehearsal_rolled_back:true,owner_admin_preserved:true,operational_counts_unchanged:true,actual_auth_session_tested:false,public_intake_enabled:false,payment_automation:false}));
} catch(error) {
  console.error('Foods requirement commissioning failed: '+(error.code||error.name));process.exitCode=1;
} finally {await client?.end();}
