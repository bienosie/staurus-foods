# Buyer requirements and follow-up

Staff can now develop a vague buyer enquiry into a traceable demand record without replacing what the buyer originally submitted. The record separates intended use, grade, quantity/unit, order frequency, shipment destination country/place, delivery window, packaging, mandatory specification, preferences and documents. Payment discussion notes remain free text for manual conversations.

Unknown details remain blank and appear as items to establish. A populated core-field list is not buyer verification, specification approval, import compliance, credit approval or a trading recommendation. Quality thresholds and units are retained in the mandatory-specification text for human review; they are not parsed into a matching engine in this increment. The enquiry's commodity is retained. Company country is not copied into shipment destination.

Every save requires a source reference, past/present check date, next action naming the responsible person, and a follow-up time. It records the signed-in staff identity and immutable version history. The follow-up date also updates the enquiry, with an activity record, in the same transaction. Both enquiry and requirement versions must match, so a later pipeline action or another staff edit cannot be silently overwritten. Original intake, stage and verification status stay unchanged. An uncertain response must be reconciled by refreshing; it cannot create duplicate requirement records.

## Access and release

The two new tables permit reads only to active staff. Direct staff writes, anonymous access and relay access are denied. Only the editor/admin save function may change requirements. Viewers can read current records/history. Disabled and nonmember accounts cannot read them. The UI escapes text, clears requirements on logout/revocation, rejects mismatched quantity/unit and reversed dates, and shows the most recent 20 history versions explicitly. Existing enquiry exports say that structured requirements/history are excluded.

The staging workflow checks the exact source in CI, takes a fresh owner-key-encrypted archive, applies only the pinned Foods migration with TLS verification, rehearses changes in a rolled-back transaction, and publishes an immutable HTTP-protected preview. It does not enable the public intake relay or deploy the production website. No new paid service, payment automation, outbound message or marketing campaign is introduced.

## Evidence status

Current deployed source: `7851fe395acbca6fd554c42b4cf4789a11cad6be`. [Open the protected Trading desk](https://preview.staurusfoods.com/crm-7851fe395acbca6fd554c42b4cf4789a11cad6be/).

[Full CRM CI 48492690696](https://github.com/bienosie/staurus-foods/actions/runs/48492690696) passed: 53 Node/PGlite/DOM tests, 42 CRM Python tests, 31 site/transport Python tests, nine real PostgreSQL/PostgREST tests, mobile/desktop Chromium journeys, and exact disposable encrypted restoration across 20 tables. [Recovery package CI 48492690674](https://github.com/bienosie/staurus-foods/actions/runs/48492690674) also passed historical/current synthetic restores and Windows parser/mock checks. The local GPG agent limitation was resolved by running the complete suite on CI, not by skipping encryption checks.

[Hosted commissioning 48492690812](https://github.com/bienosie/staurus-foods/actions/runs/48492690812) passed after a fresh 505,493-byte encrypted backup with remote checksum verification. The pinned migration was applied; original enquiries, audit history, atomic requirement/follow-up saves, stale-write denial and viewer/disabled controls passed. Synthetic changes rolled back. Admin access and operational record counts were preserved. All 16 protected manifest files passed exact HTTP checks, with anonymous denial and security headers. This is separate from the owner Auth-session walkthrough, which subsequently passed buyer requirement save/history/refresh readback on 10 December. Supplier list, manual registration fields and the empty review queue were accessible; no supplier conversion or public relay submission was performed. See [owner-session evidence](evidence/trading-desk-owner-walkthrough-2026-12-10.json).

The daily health check and encrypted backup also passed on 10 December at zero incremental service cost. [Machine-readable evidence](evidence/buyer-requirements-staging-2026-12-10.json) records the runs, checksums and limits.

The owner reported a successful local restore of the historical 9 December buyer archive. [Recovery evidence](evidence/owner-archive-restore-2026-12-10.json) preserves that scope. It does not cover the supplier/application/requirement tables added later.

Next product work: supplier relay activation checks and evidence-backed buyer identity qualification. Public intake remains disabled. This increment improves structured demand and follow-up; it does not declare the entire supplier/buyer intelligence plan complete.

The owner walkthrough exposed a current-versus-historical follow-up ambiguity. The form now takes its current date from the enquiry, including an explicitly cleared date; the requirement snapshot retains its original action/date with a clear historical label. Regression tests cover changing and clearing the pipeline follow-up without altering requirement history. Deployment verification for this correction is recorded in the walkthrough receipt.

Follow-up correction: [full CI 48494882697](https://github.com/bienosie/staurus-foods/actions/runs/48494882697) and [protected commissioning 48494882641](https://github.com/bienosie/staurus-foods/actions/runs/48494882641) passed for `7851fe395acbca6fd554c42b4cf4789a11cad6be`. The migration checksum was unchanged; its existing ledger entry was validated. A fresh encrypted backup included the labelled owner-session requirement; hosted rehearsal preserved Admin access and operational counts. All 16 protected manifest files passed anonymous denial, authenticated access, exact-byte and header checks. The owner-session save/readback evidence is for the preceding source, and the follow-up correction is covered by DOM/real Chromium regression tests and protected HTTP verification.
