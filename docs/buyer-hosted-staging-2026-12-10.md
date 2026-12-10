# Private buyer review commissioning, 10 December 2026

## Scope

This increment commissions the private buyer review schema and a new immutable staff preview. Public buyer capture remains disabled, the existing email-only website route remains unchanged, and supplier registration stays open. Payments remain manual.

Source: `5bbe63fa85056494440551ceb0d9e39f4bc88eed`.

## Transaction and recovery controls

The commissioning workflow first requires successful full CI for the exact source commit. It checks the fixed Foods hosting route and disabled buyer configuration, then saves a fresh owner-key encrypted database archive in the existing private backup area under the existing storage cap. It verifies the uploaded ciphertext checksum. The receipt must match this source and workflow run and be less than 15 minutes old. The helper retains its historical `before-supplier-migration` receipt label; the workflow and pinned migration identify this buyer update.

The database client pins the Foods project, TLS root certificate, PostgreSQL major version, migration checksum and existing active owner Admin. The update uses one database transaction. It applies only the additive buyer migration, checks table grants and row-level security, then rehearses submission, exact retry, changed replay, staff review, conversion, history and denial for Viewer, disabled and anonymous access. The rehearsal uses a savepoint. All synthetic rows and temporary owner-role changes are rolled back before the migration commits. A failed permission check rolls back the entire migration. A repeat run accepts only the same recorded migration checksum.

Operational counts are compared within the transaction's consistent snapshot. This checks that the rehearsal leaves no records; it is not a claim that genuine concurrent supplier activity stopped. The test uses database role emulation, not a fresh Supabase Auth browser session.

After database success, the workflow uploads a new immutable staff preview behind the existing Basic authentication. It verifies anonymous denial, authenticated access, security headers and exact hosted bytes for each permitted file. Existing previews and public website files are not overwritten. Buyer configuration remains disabled and supplier configuration is checked unchanged.

## Validation

[Full CI 48598675318](https://github.com/bienosie/staurus-foods/actions/runs/48598675318) passed 71 Node tests, 74 CRM Python tests, 42 site/PHP tests, real database HTTP contracts, buyer/supplier relay integration, Chromium mobile/desktop and encrypted restoration of disposable fixtures. New tests run the actual commissioning transaction twice and inject a deliberately unsafe grant to verify complete rollback. Wrong repository, branch, source identity and missing explicit commissioning settings stop before connection.

[Commissioning run 48598675480](https://github.com/bienosie/staurus-foods/actions/runs/48598675480) passed. The fresh pre-migration encrypted archive was 528,036 bytes, with SHA-256 `389c9d95c4298aa5704682eaab8a28878f8b4bc2c77e3e5839d33dca12ccd27d` verified after upload. Migration `20261210140000_buyer_applications` committed at 16:58 UTC after all transaction checks passed. Synthetic records and temporary role changes were rolled back; Admin remained active.

The [new protected staff preview](https://preview.staurusfoods.com/crm-5bbe63fa85056494440551ceb0d9e39f4bc88eed/) passed HTTP access, security-header and exact-byte checks at 16:59 UTC. A normal browser opened its staff sign-in screen successfully. This is not a signed-in review/receipt walkthrough. The prior preview remains available. See [the structured commissioning receipt](evidence/buyer-hosted-staging-2026-12-10.json).

## Remaining public launch work

- Finalise the buyer processing notice, confirmed business/postal address and buyer review arrangement. The current draft is internal.
- Deploy and check the paused public buyer bundle with the final notice, complete a labelled end-to-end browser receipt and staff readback, and verify pause/rollback before activation.
- Retain the additive queue/history tables when pausing or rolling back website files. Do not drop populated tables to revert a website release.

No genuine buyer, verified identity or profitable trade is established by this commissioning. No paid service, automatic outreach or payment processing is added. A fresh encrypted export is not a new owner-decryption/restore test; the earlier owner-reported restore remains separate evidence.
