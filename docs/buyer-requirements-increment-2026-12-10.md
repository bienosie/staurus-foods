# Buyer requirements and follow-up

Staff can now develop a vague buyer enquiry into a traceable demand record without replacing what the buyer originally submitted. The record separates intended use, grade, quantity/unit, order frequency, shipment destination country/place, delivery window, packaging, mandatory specification, preferences and documents. Payment discussion notes remain free text for manual conversations.

Unknown details remain blank and appear as items to establish. A populated core-field list is not buyer verification, specification approval, import compliance, credit approval or a trading recommendation. Quality thresholds and units are retained in the mandatory-specification text for human review; they are not parsed into a matching engine in this increment. The enquiry's commodity is retained. Company country is not copied into shipment destination.

Every save requires a source reference, past/present check date, next action naming the responsible person, and a follow-up time. It records the signed-in staff identity and immutable version history. The follow-up date also updates the enquiry, with an activity record, in the same transaction. Both enquiry and requirement versions must match, so a later pipeline action or another staff edit cannot be silently overwritten. Original intake, stage and verification status stay unchanged. An uncertain response must be reconciled by refreshing; it cannot create duplicate requirement records.

## Access and release

The two new tables permit reads only to active staff. Direct staff writes, anonymous access and relay access are denied. Only the editor/admin save function may change requirements. Viewers can read current records/history. Disabled and nonmember accounts cannot read them. The UI escapes text, clears requirements on logout/revocation, rejects mismatched quantity/unit and reversed dates, and shows the most recent 20 history versions explicitly. Existing enquiry exports say that structured requirements/history are excluded.

The staging workflow checks the exact source in CI, takes a fresh owner-key-encrypted archive, applies only the pinned Foods migration with TLS verification, rehearses changes in a rolled-back transaction, and publishes an immutable HTTP-protected preview. It does not enable the public intake relay or deploy the production website. No new paid service, payment automation, outbound message or marketing campaign is introduced.

## Evidence status

Local validation: 53 Node/PGlite/DOM tests passed, including four requirement database tests and the browser-DOM save/clear journey. The remaining local Python tests passed except the existing GPG test setup, which cannot start its agent in this environment; the complete encryption/restore suite must pass on CI before commissioning. Real Chromium mobile/desktop, PostgreSQL/PostgREST concurrency, disposable 20-table restoration and hosted commissioning results will be recorded after the run completes.

The owner reported a successful local restore of the historical 9 December buyer archive. [Recovery evidence](evidence/owner-archive-restore-2026-12-10.json) preserves that scope. It does not cover the supplier/application/requirement tables added later.

Next product work: finish the signed-in owner walkthrough, supplier relay activation checks and evidence-backed buyer identity qualification. Public intake remains disabled. This increment improves structured demand and follow-up; it does not declare the entire supplier/buyer intelligence plan complete.
