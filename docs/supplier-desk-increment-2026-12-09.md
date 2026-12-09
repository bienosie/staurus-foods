# Private Supplier desk: 9 December 2026

This increment turns a supplier contact into a follow-up record with separate commodity offers and explicit evidence. It is part of the existing Foods database and staff workspace, with no new service subscription. It does not establish a real prospect, verified commercial lot or profitable trade.

## Delivered source

- Manual application with company/contact, sourcing role/location, storage notes, lead source, application follow-up permission and a dated next action. Public registration is not yet enabled.
- Shared buyer/supplier organisation identity. Existing companies are deliberately selected after a company/email search. Name/country collisions are refused instead of silently merged. Shared email addresses do not collapse different legal companies. Existing contact differences require reconciliation.
- Multiple offers per supplier: commodity, grade, specification/units, current stock, separate ongoing capacity and period, MOQ, availability, packaging and lead time. Unknown quantities remain null, not zero or inferred capacity.
- Optional indicative supplier price with currency, kg/tonne basis, Incoterm, named place, quote date and validity. Partial price context is rejected. This is not a buyer quote or margin calculation.
- Evidence per organisation or specific offer: assertion, source reference, self-declared/document-seen/issuer-confirmed/physically-inspected level, dates, outcome, limitations and server-assigned reviewer.
- Qualification requires current supporting non-self-declared organisation evidence and a scope. Lot evidence cannot qualify the whole company. Revising or expiring the referenced evidence changes displayed qualification to review required. Company qualification does not verify individual lots.
- Follow-up and review states, including suspension/rejection, version checks for profile reviews, offers and evidence, and immutable operational snapshots. Audit metadata remains separate from those snapshots.
- Staff-only RLS, RPC-only writes, private replay receipts and no public supplier access. Supplier registration never grants a login. Search/list counts explicitly cover loaded records. Lists page at 100; offer/evidence detail lists and recent history are explicitly capped at 100.

## Acceptance evidence

Initial source: `dcd1de4b33f272cf54a6559ac66a6210adc161e5`. [CI run 48258153660](https://github.com/bienosie/staurus-foods/actions/runs/48258153660) passed the isolated Node/Python/PHP suites, protected existing preview checks and actual Chromium mobile/desktop flow. Its PostgreSQL concurrency check correctly blocked the second update but exposed HTTP 500 for SQLSTATE 40001. The correction changes deliberate version conflicts to PT409 in the supplier RPCs and existing buyer progress RPC; it preserves the version guard and activity transaction. API/UI checks recognise the explicit conflict response. Final tested source: `99c3ea7bd28ea46a5cef2ee81fdf7655c7bee774`. [CI run 48258616043](https://github.com/bienosie/staurus-foods/actions/runs/48258616043) passed on 9 December 2026 at approximately 08:12 UTC:
- 41 Node tests passed, including Supplier desk database and DOM acceptance.
- 7 real PostgreSQL/PostgREST tests passed, including concurrent duplicate requests, explicit HTTP 409 version conflicts, evidence scope and denied mutation paths.
- 39 CRM Python tests and 26 site/transport tests passed, with no skips.
- Real Chromium passed at 390px mobile and 1440px desktop widths: no horizontal overflow, valid numeric inputs accepted, stock edits and evidence creation read back, private content cleared on logout, zero page errors.
- Disposable PostgreSQL 17 encryption/decryption/restore passed for all 16 tables, with rows, policies, functions, grants, triggers and supplier directory view compared.
- The existing protected hosted Buyer desk's file/security checks passed. New preview deployment was skipped by design; the supplier migration has not been applied to the hosted database.

The earlier restore assertion was also aligned with PT409. No business-version conflict test was relaxed to accept a generic server error.

This follows [PostgREST custom HTTP error mapping](https://docs.postgrest.org/en/stable/references/errors.html#raise-errors-with-http-status-codes) and [Supabase guidance on avoiding intentional 40001 retry loops](https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b). No hosted retry loop was observed or claimed.

Local Node suite: 41 tests passed, including six supplier database scenarios and three Supplier desk DOM scenarios. The database tests cover manual parts of S01-S05, S17-S18: exact replay, rollback, deliberate identity reuse, shared-email separation, dual party roles, separate lots, stock versus capacity, price requirements, scoped/expired/revised evidence, stale writes and denied mutation paths. Matching-related parts of those scenarios are still pending because matching is not implemented.

The UI tests check unknown quantities, separate lots, safe rendering of untrusted text, duplicate-company lookup, edit readback, stale edit feedback, viewer downgrade and revoked-session clearing. The real PostgreSQL/PostgREST job additionally tests simultaneous retries and competing updates. The disposable encrypted restore verifier now includes the supplier tables and the security-invoker directory view. This is synthetic CI recovery, not the deferred restore of the actual hosted backup.

This execution environment cannot start its GPG agent and its Chromium wrapper has no browser binary. The full encryption regression and actual Chromium mobile/desktop checks therefore run on the existing public GitHub Actions runners. Local DOM success is not described as a browser visual inspection.

## Deployment and next work

The migration is `supabase/migrations/20261209070000_supplier_desk.sql`. Apply only this new file to an existing commissioned buyer database, once, after successful isolated tests and a verified pre-migration backup. Do not rerun the original schema. It uses a transaction, preserves existing buyer tables and adds role backfill plus a trigger for new buyer enquiries. Notify PostgREST to reload schema is included.

Hosted commissioning is now complete for source `9a41a2d4afebb1edb229aa0d0f518e040f42e20f`. [Commissioning run 48260247294](https://github.com/bienosie/staurus-foods/actions/runs/48260247294) passed after [full source CI 48260247231](https://github.com/bienosie/staurus-foods/actions/runs/48260247231). [Open the protected Trading desk](https://preview.staurusfoods.com/crm-9a41a2d4afebb1edb229aa0d0f518e040f42e20f/).

A fresh 433,620-byte encrypted export was stored privately and checksum-verified before the pinned supplier migration was applied. Hosted SQL checks passed for RLS/grants, scoped qualification, duplicate requests, stale writes and viewer/disabled denial. All synthetic changes and temporary role changes were rolled back, the owner remains Admin and the buyer count was unchanged. Separate anonymous REST requests to the supplier directory/offers/evidence returned HTTP 401 with permission denial. These SQL identity checks are not a signed-in Supabase Auth browser rehearsal.

The new immutable preview passed anonymous denial, authenticated HTTP access, exact file checksums and security headers. The older preview remains available. The password-reset link reuses the already allowed protected recovery destination. No new Auth redirect wildcard was added. The [machine-readable receipt](evidence/supplier-hosted-staging-2026-12-09.json) records scope and limits. Back out the interface by returning to the previous protected bundle; retain new data rather than dropping supplier tables.

The next product capability is the short mobile supplier application feeding a controlled review queue, with retry protection, spam controls and accurate consent/source handling. Marketing publication follows validation of that journey. Structured buyer demand and filtered offer shortlists can then build on the supplier records.

Remaining limits: no evidence uploads, contact reconciliation UI, allocation or automated matching, cleared-funds/procurement gate, landed-cost calculation or public intake. No genuine supplier record, outreach, advertising spend or production website release has been created by these tests. The full hosted restore remains deferred as agreed.

## Current product direction

Payments remain manual and subject to discussion, as confirmed by Stephen. The next product work is genuine supplier/buyer onboarding, not payment processing. See [the onboarding priority](onboarding-priority-2026-12-09.md). Public registration is still pending, including a phone-only contact route.
