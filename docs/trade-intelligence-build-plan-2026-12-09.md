# Staurus Foods: supplier and buyer intelligence build plan

Owner: Stephen. Latest checkpoint: 10 December 2026. **Supplier and buyer onboarding routes are open** at https://staurusfoods.com/supply.html and https://staurusfoods.com/enquire.html. Stephen reviews incoming applications, with delegated tasks available for authorised colleagues. The initial onboarding release is complete; the broader matching/commercial roadmap below remains future work. Working branch: `feature/phase-2-buyer-crm`.

## Purpose and boundaries

Build a private operating system that turns supplier evidence and buyer requirements into qualified trading opportunities, with a clear next action and accountable human decisions. Registration totals, social engagement and an attractive dashboard are not proof of commercial readiness.

Start with dry, storable Nigerian commodities, prioritising hibiscus, sesame and soya beans. Retain the broader existing product catalogue. Support overseas demand without assuming that a country or regional label establishes import eligibility. Start small, source against confirmed orders and cleared available buyer funds, and scale from successful transactions. The system must never interpret a Won stage, payment promise or uploaded payment screenshot as permission to purchase stock.

Use the existing dedicated Foods Supabase project, subject to measured capacity. Do not create another database, reuse property infrastructure or incur an upgrade by default. Keep one organisation identity with explicit buyer/supplier roles; a business can have both. Supplier applications do not require public staff-account creation or grant dashboard access.

Marketing feeds qualified records into the database. The database shows suitable opportunities, missing evidence, next actions and commercial outcomes. Human staff control verification, quotation, outreach and procurement decisions. Initially use transparent matching rules. AI may later assist extraction and summaries, but it must show its sources, distinguish inference and never invent grades, stock, certificates, prices or buyers.

## Verified position

The table includes the 10 December hosted receipts, owner-session walkthrough and buyer activation. Earlier reviews established the source baseline. Opening the forms does not prove genuine counterparty quality or complete the wider intelligence roadmap. Historical checkpoints below are retained as release history.

| Capability | Evidence and present status | Important limit |
| --- | --- | --- |
| Public website and enquiry delivery | Both public onboarding forms are open; actual hosted buyer receipt/retry and live pause/reopen passed | Email alert delivery is distinct from the confirmed database receipt; no genuine acquisition inferred |
| Dedicated Foods database | Separate Free-plan Foods project, `fpseihhfrkhpbmpahqgm` | No property database reuse; no upgrade made |
| Buyer desk | Protected staging: organisations, contacts, enquiries, follow-ups, samples, draft quotes and activities | Not a complete supplier/buyer intelligence system |
| Hosted buyer workflow | Owner signed in; synthetic enquiry, sample and draft quote saved and read back | Synthetic fixture is not commercial activity |
| Access controls | Existing real session tested sequentially as Editor, Viewer and disabled; Admin restored | Independent identities and full Auth-session checks remain; new access-refresh UI needs signed-in recheck |
| Application checks | [CRM run 48631289432](https://github.com/bienosie/staurus-foods/actions/runs/48631289432) passed; [buyer opening 48631289363](https://github.com/bienosie/staurus-foods/actions/runs/48631289363) verified live open/pause/reopen | Technical checks do not establish market or trading suitability |
| Backup | Real export encrypted, downloaded, checksum-verified, copied to private hosting; owner reported successful decryption and supplied archive inventory | Daily encrypted capture and three daily health checks commissioned at $0 incremental service cost; historical buyer archive restore reported passed by the owner on 10 December; current archive isolated restoration also reported passed by the owner on 10 December; replacement managed-service recovery remains unverified, automatic retention deletion is not enabled |
| Supplier registration and verification | Protected hosted PHP-to-Supabase receipt passed; owner Admin reviewed and converted the same labelled application into an unqualified supplier, then marked the synthetic fixture Rejected | Protected normal-browser form POST and queue review passed; public supplier intake is open; genuine supplier qualification remains manual; zero offers or evidence invented |
| Structured buyer requirements | Versioned requirements, mandatory specification/preferences, source/check date and follow-up implemented; owner-session save/history/readback passed | Missing details remain explicit; no automatic buyer verification or matching |
| Matching and commercial safeguards | Not implemented | No automated supplier recommendation, margin or cleared-funds gate |
| Marketing attribution | Hosted supplier receipt retained source, campaign and application-contact permission; exact retry created one application | Protected normal-browser attribution passed; real campaign acquisition and cross-channel identity/quality reporting remain pending |

Evidence: [commissioning history](phase-2-recovery-access-2026-12-08.md), [hosted backup receipt](recovery/hosted-backup-2026-12-09.json), [current implementation and limits](../crm/README.md), [draft PR #2](https://github.com/bienosie/staurus-foods/pull/2).

The owner completed the isolated historical archive rehearsal on 10 December and supplied the PASS output. See [the evidence](evidence/owner-archive-restore-2026-12-10.json). That earlier result covered the historical archive only. The owner has since also supplied a PASS for the current 10 December archive; see [the current recovery result](current-archive-recovery-2026-12-10.md). Neither result activates live intake or verifies replacement managed services.

## Build order and acceptance criteria

### 1. Supplier desk and progressive registration

Deliver a short mobile-friendly supplier application and a private supplier desk. Collect the minimum needed to follow up, then request detailed evidence during qualification. The initial form should ask company/contact, producer/aggregator/exporter role, location, commodity, indicative quantity/unit, availability and contact permission for the application. It must not require banking details, ID documents or certificates simply to register interest.

Use separate records for:

- Organisation/contact identity and party roles, reusing the existing identity layer after deliberate reconciliation.
- Supplier profile: sourcing locations, supplier type, handling/storage capability and commercial contact.
- Commodity offer or lot: commodity/grade, specification with units, quantity basis, current available quantity versus ongoing capacity, season/window, MOQ, packaging, lead time and price context.
- Evidence: what assertion is supported, document/source reference, issue/expiry dates where relevant, checked date, reviewer, outcome and limits. Evidence files require private access and an upload policy before uploads are enabled; initially a controlled reference can suffice.
- Qualification/history: submitted, under review, evidence requested, qualified for specified scope, suspended or rejected. Record reasons, reviewer, next action and review date. A verified business does not make every lot verified.

Price context includes currency, quantity basis, Incoterm/named place where relevant, quote date and validity. Unknown stays unknown. Preserve history when capacity, evidence or availability changes.

Pass when a staff member can register, find, qualify and follow up a supplier; distinguish two offers from that supplier; see exactly what is verified; and detect an obvious duplicate without silently merging different companies. Public registrants cannot see supplier or buyer records. A repeated request creates one application. Supplier permissions and audit behaviour pass isolated tests before any hosted migration is applied.

### 2. Structured buyer demand

Extend the existing enquiry rather than replacing its tested workflow. Capture commodity/use, required grade, specification thresholds and units, volume/unit, order frequency, destination country/port, delivery window, packaging, documentation and payment expectations. Store mandatory requirements separately from preferences. Make incomplete requirements visible and attach a follow-up task.

Pass when a staff member can turn a vague enquiry into a specific requirement without inventing missing values; distinguish a one-off order from recurring demand; and record the buyer's verification scope and source. Keep company country separate from shipment destination. Enquiry contact permission is not blanket marketing permission.

### 3. Explainable matching

For a selected demand, show candidate offers with reasons, evidence dates and next action. Keep three distinct outcomes: eligible for human review, conditional/information needed, and incompatible. A confirmed hard mismatch cannot be offset by a good overall score. Unknown or stale evidence cannot become an unconditional match.

Check commodity/grade, required quality parameters, available quantity, MOQ, timing, packaging, origin and relevant documentation. Compare money only after currency, units, Incoterm, named place and dates align. Do not equate monthly sourcing capacity with stock available now or allocate the same lot twice. Multi-supplier fulfilment requires explicit review of combined capacity, lot consistency and logistics.

Pass when every recommendation explains its basis and unresolved conditions, all hard-mismatch fixtures are excluded, and changing an offer or evidence status invalidates an outdated recommendation. Recommendations do not automatically contact a buyer or commit stock.

### 4. Marketing and acquisition integration

Prepare distinct supplier and buyer landing journeys. Map website forms, trade-platform profiles, organic social, approved advertising, WhatsApp/manual enquiries and referrals to one controlled intake model. Campaign and creative identifiers should survive capture where supplied; preserve first-touch and enquiry-touch attribution separately. An unknown source remains unknown.

Implement validation, spam/rate controls, exact-request retry protection and staff duplicate review. Maintain channel-appropriate permission, objection/unsubscribe state and provenance. Do not send automated outreach or launch ad spend merely because records exist. The publishing system should remain separate from private commercial data, receiving only the approved content and aggregates it needs.

Pass when a labelled test from each enabled route reaches the intended supplier/buyer queue exactly once under a repeated request, attribution is retained, channel permission is accurate, and outages have a visible reconciliation path. Relevant public publishing and real-message tests require their existing action authorisation.

### 5. Opportunity and transaction controls

Connect demand, selected supplier offer(s), sample outcome and quotation in one opportunity. Track costs by currency/basis and dated assumptions: procurement, inland movement, inspection/testing, packaging, documents, freight, payment/FX charges and applicable other costs. Unknown costs prevent a claim of confirmed profit. Keep forecast contribution separate from realised results.

Track buyer acceptance/order, payment arrangement, funds clearance evidence and procurement approval separately from sales stage. Staff must verify cleared available funds before procurement under the current model. An escrow commitment, letter of credit, transfer screenshot or accepted quotation is not automatically usable procurement cash. Changes to the financing model need explicit owner review.

Pass when an accepted quote with no cleared funds cannot be treated as purchase-ready, negative/unknown contribution is visible, failed samples block the affected lot, expired quotes require review, and supplier substitution leaves a clear audit trail.

### 6. Controlled pilot and release readiness

Rehearse the complete process with labelled synthetic records before importing verified real records. Suggested pilot shape, not a claim of existing prospects: one commodity (hibiscus), ten supplier scenarios and five buyer-demand scenarios, covering the failures below. Do not measure success by the size of the contact list.

After scenario acceptance, retain the current archive restore evidence and complete the remaining hosted, privacy, intake, failure-monitoring and rollback checks. Record owner/alternate, backup retention/frequency and reconciliation responsibilities. Remove or explicitly exclude synthetic fixtures. Then review an initial small live pilot before expanding commodities, channels, automation or volume.

## Stress-test matrix

These are acceptance targets. The linked increment receipts give the scope of each executed check. S01 exact retry now passed on the hosted relay and staff queue. Parts of S15–S18 passed in isolated/component tests and the hosted checks; do not extrapolate them to untested channels, matching or finance. S21 has owner-reported isolated restore passes for both the historical buyer archive and the current 10 December archive; replacement managed-service recovery remains outside those results.

| ID | Scenario | Required result |
| --- | --- | --- |
| S01 | Same supplier submits twice; a retry uses the same request ID | One application for the retry; possible separate duplicates enter staff review |
| S02 | Two different companies share a contact email, or one firm buys and sells | Preserve legal identities; support dual roles without overwriting history |
| S03 | Supplier claims a certificate but supplies no evidence | Unverified claim, visible follow-up; no certification badge |
| S04 | Evidence expires or supplier is suspended after a match | Recommendation becomes conditional/ineligible; reviewer sees why |
| S05 | Supplier states 20 tonnes/month capacity but only 2 tonnes available | Current availability controls the order match; capacity remains separate |
| S06 | Buyer needs a specification the offer fails; other fields match | Hard mismatch excludes that offer from eligible recommendations |
| S07 | Mandatory buyer specification or supplier result is missing | Conditional result with the precise missing field and next action |
| S08 | Prices use kg versus tonnes, different currencies or EXW versus CIF | No direct cheapest/profit comparison until normalised with dated assumptions |
| S09 | Two opportunities use the same available lot | No silent double allocation; explicit hold/availability review |
| S10 | Required date cannot be met, MOQ exceeds demand or packaging differs | Incompatible or explicitly conditional; no automatic match |
| S11 | Sample fails, then supplier substitutes another lot | Failed lot remains blocked; replacement needs its own evidence/sample decision |
| S12 | Buyer accepts a quote but has not provided cleared funds | Not purchase-ready; no procurement commitment implied |
| S13 | Freight/FX changes erase forecast contribution | Outdated calculation is flagged; quote/approval is reassessed |
| S14 | Same lead arrives through a platform and WhatsApp | Source history retained; identity review avoids duplicated commercial opportunity |
| S15 | Spam or malicious/free-text input is submitted | Validation/rate limits apply; escaped display; no script execution or staff authority |
| S16 | CRM or notification transport fails during submission | Accurate acknowledgement, durable handling where available and visible reconciliation |
| S17 | Viewer/disabled user tries to change verification, export or allocate an offer | Access denied; no stale private data or misleading success |
| S18 | Two staff change the same supplier evidence/offer simultaneously | Stale updates are rejected or explicitly reconciled; no silent overwrite |
| S19 | User objects to marketing but has an active enquiry | Marketing suppression respected; operational enquiry handling remains distinguishable |
| S20 | More than 100 records exist and staff filters/exports | Totals and coverage are explicit; no partial dashboard described as whole database |
| S21 | Database is lost and only retained ciphertext plus recovery material remain | Actual isolated restore verified before live intake; not satisfied by listing/decryption alone |

Use deterministic synthetic fixtures and assert outcomes. Do not put invented counterparties into operational prospect lists. Repeat relevant tests after changes; repeat full commissioning only when a material change warrants it.

## Measures that show fitness for purpose

- Qualification: count and proportion with dated evidence, usable commodity offers and a named next action; keep submitted and qualified counts separate.
- Demand: qualified enquiries with complete mandatory requirements and response/follow-up performance.
- Matching: eligible versus conditional versus incompatible offers, missing-data reasons and staff acceptance of proposed matches.
- Acquisition: qualified supplier/buyer records by source; cost per qualified record only where spend and attribution are actually captured.
- Commercial progression: sample outcome, quote acceptance, funded orders, forecast versus realised contribution and repeat orders. A Won label is not realised revenue.
- Operations: duplicate/unreconciled submissions, stale records, denied-access checks, backup failures and successful recovery evidence.

During the first pilot establish real baselines before inventing performance targets. Each build increment must state: what changed, which scenario IDs passed, what remains unverified, and the next commercial capability unlocked.

## Immediate next increment

Both public onboarding routes are open following the passing release checks. The immediate priority is to onboard genuine suppliers and buyers: establish contactability and company identity, collect lot evidence and written demand, and record source and a dated next action from the first record. Stephen reviews applications each working day and closed/inactive records every three months, delegating tasks to authorised colleagues when available. Payments remain manual, and no campaign or automated outreach follows from opening the forms.

The 10 December hosted receipt and owner review/conversion are recorded in [the setup/result report](hosted-supplier-receipt-setup-2026-12-10.md) and [evidence receipt](evidence/hosted-supplier-receipt-2026-12-10.json). The sole synthetic supplier is explicitly labelled TEST ONLY, Rejected, has zero offers/evidence, and must be excluded from genuine-prospect counts. The CI headless browser was blocked by hosting Security Verification. The normal owner browser has now completed the protected form submission successfully, with one receipt, preserved attribution, server cleanup and staff queue review. The new synthetic application is Closed with an explicit no-contact/no-trade note and was not converted to a supplier; see [the normal-browser evidence](evidence/owner-browser-supplier-2026-12-10.json). A [protected current-archive recovery download](current-archive-recovery-2026-12-10.md) was used for owner-local decryption and testing. Its temporary page has been removed after the reported PASS, with the original private encrypted archive retained and checksum-verified. The owner has now reported PASS for the current archive local restore; the hosted browser-form gate has now passed. Permanent private configuration is installed, and Stephen is the initial reviewer. The five-file public supplier release has now been opened with his approval. Hosted private configuration, paused POST response and rollback to the original absent-file state have passed. Stephen owns initial review, including a three-month necessity review of closed/inactive applications. Approved opening and live-page verification are complete; see [the procedure and installation receipt](supplier-intake-operations-2026-12-10.md).

This plan defines the expanded product scope; it does not mark any unimplemented module complete or authorise paid campaigns, bulk messages, new paid infrastructure or live deployment by itself.

## Supplier increment checkpoint

The private manual supplier desk is implemented in source, with migration, scoped evidence, offer history and acceptance tests. See [the increment record](supplier-desk-increment-2026-12-09.md) and [current onboarding direction](onboarding-priority-2026-12-09.md). This advances step 1 without adopting the later optional commercial-plan suggestions as mandatory scope. Public supplier intake was subsequently opened on 10 December; genuine acquisition and qualification remain ongoing work.

## Owner direction: onboarding first, payments manual

Stephen confirmed on 9 December 2026 that payment arrangements remain manual and subject to conversation with each counterparty. The current build priority is onboarding genuine suppliers and buyers: identity, contactability, source, evidence, commodity availability/requirements and a named next action. No payment processor, automated collection, escrow integration or automated procurement approval is in scope for this stage. Commercial terms can be noted manually after discussion; registration, qualification and Won do not establish receipt of money or authority to procure. The later transaction controls are a future proposal, not a prerequisite to building these onboarding journeys.

## Supplier application increment, 9 December 2026

The short supplier form and staff application queue are now implemented in protected preview, including phone-only applications, preserved source/permission, review history and deliberate conversion to an unqualified supplier. At that increment, public submissions were disabled. The later approved supplier opening is recorded below. Payment arrangements remain manual. See [implementation and deployment evidence](supplier-application-increment-2026-12-09.md) for exact tested source, scope and remaining activation checks.

## Buyer requirements checkpoint, 10 December 2026

The next private increment records structured demand, explicit unknowns, mandatory requirements versus preferences, dated source references and versioned follow-ups. See [implementation and evidence status](buyer-requirements-increment-2026-12-10.md). Payment processing remains manual. Original intake and buyer verification are not replaced or automatically approved.

The [buyer capture preparation](buyer-capture-hardening-2026-12-10.md) hardens browser retries and the optional PHP relay. Public buyer capture remains disabled pending deliberate company reconciliation, private configuration, an accurate processing notice and hosted commissioning. The live supplier route is unaffected.

The [buyer review queue increment](buyer-application-increment-2026-12-10.md) adds immutable initial claims, staff review and deliberate company/contact selection before an enquiry joins the buyer desk. The source changes and additive migration are not yet deployed. Separate private buyer configuration was subsequently installed disabled, with bounded abuse controls passing source tests. See [the configuration evidence](buyer-private-configuration-2026-12-10.md). Two launch stages remain: the buyer processing notice/operating procedure, and hosted commissioning with activation. The new public handler and migration remain undeployed.

## Supplier release checkpoint, 10 December 2026

The paused five-file supplier release is deployed at `https://staurusfoods.com/supply.html`. Hosted private configuration, exact public bytes, disabled POST behaviour and rollback to the original absent-file state passed. The normal browser confirmed the opening-soon page. The operational pause control also passed on the already paused configuration; a live enabled-to-paused transition has not been exercised. The opening control subsequently passed exact-source CI and the approved hosted execution; see [opening evidence](evidence/supplier-registration-open-2026-12-10.json). Stephen owns review and confirmed a manual three-month necessity review of closed/inactive records, with no automatic deletion. [Release and control evidence](supplier-intake-operations-2026-12-10.md) records the limits. Buyer website-to-CRM capture remains separately disabled; no buyer acquisition release is implied.

## Private buyer deployment checkpoint, 10 December 2026

The additive buyer review migration and new protected staff preview are now deployed. [Commissioning evidence](buyer-hosted-staging-2026-12-10.md) records the fresh encrypted backup, atomic permission/review rehearsal, rolled-back synthetic records, preserved Admin access and exact hosted preview checks. The normal browser reached the staff sign-in screen; signed-in buyer walkthrough and public receipt checks remain outstanding. The public buyer handler and final notice remain undeployed. Buyer capture is disabled and supplier registration remains enabled. Finalise the buyer notice and operating details, then commission the paused public bundle and activate after the hosted checks pass.

## Confirmed address and delegation, 10 December 2026

Stephen confirmed **52 Awolowo Road, Ikoyi, Lagos, Nigeria**, with a necessity review of closed/inactive applications every three months and an option to delegate to colleagues. The buyer notice copy is prepared for the matching public capture release. It must not replace the live email-only notice independently.

The [staff task increment](staff-task-delegation-2026-12-10.md) implements Admin assignment to existing active Editors/Admins, assignee progress, versioned history and quarterly rescheduling after a recorded completion. This does not grant colleagues account access, send messages or delete records. The first operational review is scheduled for 10 March 2027, initially with Stephen. Deployment evidence is recorded in that increment report. Supplier intake remains open; buyer public intake remains disabled until the hosted public release checks are complete.

## Public buyer commissioning checkpoint, 10 December 2026

The six-file buyer release and matching processing notice are now deployed paused. Exact original-file rollback and the paused hosted response passed. Supplier files/configuration remain unchanged and enabled. The normal Cloud Browser confirmed the live pause message and published notice with the confirmed address.

The hosted PHP service and actual Supabase gateway passed receipt, exact retry and changed-replay checks. One synthetic application was received and subsequently closed through the staff review RPC, preserving two history entries; no company, contact, supplier or sales enquiry was created. It is not a qualified buyer. The temporary test installation was removed and aggregate evidence retained privately. See [buyer intake operations](buyer-intake-operations-2026-12-10.md).

Activation with a live pause/reopen check is prepared, gated on exact public bytes, hosted evidence and full CI. Public buyer intake remains paused pending the final staff-session check and activation. Payments remain manual and no campaign or external prospect message is authorised by this commissioning work.

## Onboarding release completed, 10 December 2026

The connected Edge browser successfully used the existing staff sign-in and displayed the closed hosted buyer test, its receipt and original/history records, and the quarterly task assigned to Stephen for 10 March 2027. No application or task was altered in that walkthrough. Buyer capture was then enabled following full CI and exact hosted evidence checks. The live open/pause/reopen rehearsal passed at 19:44 UTC; supplier registration was unchanged. Both public forms were subsequently visible in the connected browser. See [the completed operating record](buyer-intake-operations-2026-12-10.md) and [opening evidence](evidence/buyer-registration-open-2026-12-10.json).

The initial supplier/buyer onboarding release is complete. Genuine supplier qualification, written buyer requirements and profitable trading remain commercial work. Matching, advanced financial controls and marketing execution are not marked complete. Existing staff permission requirements and manual payment decisions remain in force, with USD 0 incremental service cost.
