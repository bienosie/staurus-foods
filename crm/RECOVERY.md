# Foods encrypted backup and recovery

Status as of 10 December 2026: the first actual Foods database export is encrypted to the owner-confirmed recovery key, downloaded and checksum-verified. The owner confirmed a separate private-key backup. Scheduled encrypted capture is active at zero incremental service cost; the owner reported a successful isolated restore and local SQL permission checks for the 9 December archive. This archive predates the supplier/application tables; current-schema and full managed-service recovery remain unverified. Capture/storage and proven recovery are separate statuses. No paid upgrade is active. Live CRM intake remains disabled. See [the hosted receipt](../docs/recovery/hosted-backup-2026-12-09.json).

See [owner restore evidence](../docs/evidence/owner-archive-restore-2026-12-10.json). The pasted PASS output is recorded without claiming independent inspection of the local JSON report or archive checksum.

## Capture

`scripts/encrypted-backup.py` streams a single PostgreSQL custom-format dump straight into GPG public-key encryption. No unencrypted dump is written to disk. The CLI defaults to `db.fpseihhfrkhpbmpahqgm.supabase.co:5432`, database/user `postgres`, and verifies the TLS certificate and hostname. For IPv4-only runners, explicitly set `SF_CRM_BACKUP_CONNECTION=session` to use the Foods dashboard-verified `aws-1-eu-west-2.pooler.supabase.com:5432`, user `postgres.fpseihhfrkhpbmpahqgm`, database `postgres`. Both targets are pinned; inherited libpq settings cannot redirect them. There is no automatic fallback or transaction-pooler mode.

The dump includes all accessible schemas, including public business records, private staff/intake/audit tables and Auth records. If managed-schema permissions prevent a complete dump, the command fails. Do not bypass this by excluding private or Auth data. Review the supported Supabase backup method and revise the procedure with equivalent coverage.

Both export and encryption must succeed. PostgreSQL diagnostics also block publication for private review. Output has owner-only permissions, a SHA-256 receipt and no-overwrite publication. Failed/interrupted runs remove encrypted temporary files. Power loss or SIGKILL can leave `.sf-backup-*.partial` files; these are not completed backups. A receipt explicitly reports `restore_verified: false`. A checksum is not a signed proof of origin; preserve receipts and storage logs separately.

## Operator setup

Use a trusted Linux machine with Python 3, GnuPG and PostgreSQL client 17 or newer, at least as new as the actual server. This client version supports the system certificate store. Verify versions during commissioning.

1. Agree a recovery key with the owner, independently verify its full fingerprint, and import only its public part on the backup machine. Keep the private key and passphrase with the recovery owner, separately. Never use the disposable CI key for real backups.
2. Create a private `0600` PostgreSQL password file outside the repository. Match the selected pinned host/user above, port `5432` and database `postgres`. Enter the database password locally in a trusted editor, following PostgreSQL escaping rules. This is separate from the Supabase dashboard and CRM login passwords. Do not put it in chat, shell arguments or logs.
3. Set `SF_CRM_BACKUP_PASSFILE` to that file's absolute path. TLS uses the system trust store. If required, obtain and inspect the project's root CA and set `SF_CRM_BACKUP_ROOT_CERT` to its local path. Keep `verify-full`.
4. Choose an operator-owned directory with mode `0700`, outside Git, deployment folders and all web roots. The tool rejects paths inside this repository and shared directories; the operator must check other web roots. Set `FOODS_BACKUP_DIR` and the verified `FOODS_RECOVERY_FINGERPRINT`, then run:

```sh
python crm/scripts/encrypted-backup.py \
  --recipient "$FOODS_RECOVERY_FINGERPRINT" \
  --output "$FOODS_BACKUP_DIR/foods-2026-11-29T090000Z.dump.gpg"
```

Use a fresh UTC timestamp each run. A non-zero exit means no success receipt. Check prerequisites/connectivity privately; export diagnostics require secure operator review. The script deliberately does not print buyer-sensitive database errors. Do not enable shell tracing around credentials.

## Hosted restore commissioning

Windows owner instructions are in [WINDOWS-RECOVERY-SETUP.md](WINDOWS-RECOVERY-SETUP.md). The private key must be created and retained by the owner, not generated in CI.

The separate `Foods backup read-only preflight` workflow uses the `foods-backup` environment, restricted to `feature/phase-2-buyer-crm`. It checks the saved password through the pinned session pooler with `verify-full`, a read-only transaction, and PostgreSQL 17. It reports only server version and aggregate table accessibility. It does not dump data, send mail, change records, verify restore or schedule backups. It runs on relevant commissioning-branch changes or manual dispatch; PR events cannot access the password. The temporary escaped password file is private, mounted read-only into the client, and removed afterwards. Failed certificate validation must be resolved with the verified project CA, never by disabling TLS validation.

1. Record source project, client/server versions, source commit, timestamp, checksum and recovery fingerprint. Transfer ciphertext and receipt to agreed access-controlled storage independent of the database account, then retrieve that copy.
2. Verify its checksum and decrypt using the recovery key on a trusted recovery machine. For hosted data, write to a private file on encrypted storage and require successful GPG completion **before** running database commands. Inspect `pg_restore --list` for business/private/Auth content, policies, functions and sequences without publishing buyer data.
3. Restore only to a reviewed isolated target, never the Foods source or a property project. Global database roles are not in a `pg_dump` archive. Managed roles, Auth schemas, extensions and ownership need a compatible target and reviewed restore order. Follow Supabase's restore procedure; do not blindly recreate managed schemas or use `--clean` on a managed project. Record any approved exclusions and separately restored equivalent content.
4. Compare every Foods business/private table present in the chosen archive, Auth identities/staff UUID relationships, row counts/digests, sequences, grants, RLS, functions and triggers. Newer archives also include supplier offers/evidence/history and applications/review history. Verify genuine editor/viewer/non-member/revoked-member Auth and HTTP behaviour, progression and stale-write rejection. The disposable verifier is a reference, not a script to repoint at a live project.
5. Recover service settings separately: Auth providers/redirects, disabled public signup, keys, mail configuration, Storage files and web-host secrets. A logical database dump omits these, global role passwords and point-in-time history.
6. Record results without buyer details; remove decrypted files and isolated data under the agreed policy. Only mark backups operational after the actual hosted recovery passes.

## Operations to configure

Commissioning on 9 December 2026: the saved `FOODS_BACKUP_DATABASE_PASSWORD` now authenticates successfully through the fixed session pooler with `verify-full` and the verified project CA. [First hosted export](https://github.com/bienosie/staurus-foods/actions/runs/48199896468) succeeded. The owner controls private-key custody; only the independently confirmed public key is installed on the runner. A durable encrypted copy has been saved for the owner. The seven-day GitHub artifact is a temporary commissioning copy, not the retention policy.

The [authenticated CloudNext inspection](https://github.com/bienosie/staurus-foods/actions/runs/48200954216) passed with the provider-confirmed RSA host identity and RSA/SHA-2 signatures. The account's SFTP home is `/home/staurusfoods.com`, different from the path shown in the hosting file manager. Its `private-backups` directory is a sibling of `public_html` and `preview-site`. The new storage workflow is restricted to the one checksum-confirmed commissioning archive and a private `foods-crm` child folder. [Storage run 48201327482](https://github.com/bienosie/staurus-foods/actions/runs/48201327482) succeeded: ciphertext and receipt remote checksums matched, files are 0600 and the new folder is 0700. This establishes protected storage, not database recovery.

Assign owner/alternate, protected storage, retention, frequency, maximum acceptable data loss and recovery time. Daily encrypted export and three daily health checks are active under the [free operations policy](../docs/foods-free-operations.md), with a 128 MiB daily-storage cap and no automatic deletion. The owner copy of the first archive predates later supplier/application schema additions. Configure missed-run/failure alerts and regular restore checks; do not purge good backups after failed runs. Account for previously deleted buyer data when restoring old copies.

## Verification scope

Python tests use real GPG round trips and exercise failed producers, diagnostics, unavailable keys, timeout cleanup, permissions, existing files, symlinks and connection overrides. CI encrypts a populated disposable PostgreSQL dump using the same pipeline, decrypts it into an empty database, and runs the existing data/permissions/behaviour restore checks. The temporary passphrase-free test key is destroyed. These checks do not prove hosted permissions, managed Auth recovery, operational key custody or a restore to a fresh Supabase project.

References: [pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html), [TLS verification](https://www.postgresql.org/docs/17/libpq-ssl.html), [password files](https://www.postgresql.org/docs/17/libpq-pgpass.html), [Supabase backups](https://supabase.com/docs/guides/platform/backups), [Supabase restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
