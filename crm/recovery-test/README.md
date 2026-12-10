# Owner Windows archive restore rehearsal

This is a local test package, not a replacement Supabase service. It needs Windows PowerShell 5.1 and the existing Docker Desktop Linux engine. The standalone `Test-Foods-Recovery.ps1` embeds only the reviewed `run.sh`, `roles.sql` and `verify.sql`; it does not download SQL or access the recovery private key. `build-wrapper.py` regenerates that file and CI checks exact parity.

## What it does

- Validates a decrypted PostgreSQL custom-format `.dump`, up to 100 MiB.
- Requires `desktop-linux` to use a local Windows named pipe. Remote Docker contexts are rejected.
- Downloads the exact Supabase PostgreSQL image digest tested in CI, before mounting the backup.
- Starts a non-root, network-isolated, read-only container without published ports. Only the archive and temporary kit are mounted read-only. The database and logs are confined to a size-limited temporary filesystem.
- Restores every archive entry in one transaction, retaining ownership and ACLs. It neither strips managed schemas nor skips failed entries. Known Supabase roles are provisioned locally as test scaffolding, not recovered passwords/permissions.
- Checks Foods RLS coverage, staff/Auth UUID relationships, viewer/editor/non-member/disabled/anonymous SQL behaviour and stale-write rejection. Temporary role and data changes roll back; restored row digests are compared before/after the rehearsal.
- Removes its own uniquely named container and temporary kit. It leaves the original archive unchanged and saves a small aggregate report under `%LOCALAPPDATA%\StaurusFoods\RecoveryReports`.

## Owner step

Download `Test-Foods-Recovery.ps1` to your Downloads folder. Open ordinary Windows PowerShell and run:

```powershell
& "$env:USERPROFILE\Downloads\Test-Foods-Recovery.ps1" -DumpPath 'C:\Users\bieno\OneDrive\Staurus Foods Nigeria\Staurus-Foods-Backup-2026-12-09.dump'
```

If Windows marks the reviewed download as blocked, use **Properties > Unblock** for this file only. Do not change the machine-wide execution policy. If a managed policy blocks it, report that restriction and stop.

Keep Docker Desktop running. The first image download may take a few minutes. A success message must say **PASS: complete archive restore and local SQL permission checks**. Share that summary or the fixed failure stage, not the dump, secret key, passphrase or raw SQL logs.

The path above is the archive Stephen identified on 9 December. That first archive predates the supplier/application migrations. Testing it verifies its own historical contents, not recovery of later tables. A newer archive needs its own checksum/decryption and test when available.

## Limits

No source-database comparison, original global-role recovery, managed Auth service, sign-in sessions, provider/mail settings, Storage object files or Vault secret decryption is verified. The report explicitly keeps `full_recovery_verified: false`. A successful local restore is useful evidence about the chosen archive, not a claim that a fresh hosted Supabase project has been fully recovered.

CI tests historical buyer-only and current supplier/application schemas with synthetic data, plus Windows parser and mocked argument/cleanup tests. It never receives a real owner archive or private recovery key. Standard runners are restricted to the public Foods repository; no additional subscription is introduced.

## Tested package

Source `8b57a570078747b6ed836a7a401f59aec9b3335e` passed [recovery package CI 48394888882](https://github.com/bienosie/staurus-foods/actions/runs/48394888882) and [CRM CI 48394888712](https://github.com/bienosie/staurus-foods/actions/runs/48394888712) on 9 December 2026. The two real container restores use synthetic historical/current archives; the Windows runner test mocks Docker and verifies argument isolation, refusal of a remote context, reporting and cleanup. On 10 December the owner supplied the successful PASS output for the 9 December archive. See [the receipt](../../docs/evidence/owner-archive-restore-2026-12-10.json). The local report itself has not been inspected here; this does not cover later schema additions.

Standalone script SHA-256: `11247a2a30c127afd935daab2c514ec4d6605bbdd03e10f6e0efc5d2ddd228a5`.
