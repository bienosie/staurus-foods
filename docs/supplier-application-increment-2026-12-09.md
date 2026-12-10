# Supplier applications and staff review

The next increment collects a contactable supplier prospect, preserves the original claim and its source, and gives staff a controlled review queue. Payment arrangements remain manual. There is no checkout, automated procurement or automatic verification.

## Journey

1. A phone-friendly form collects business/trading name, country, contact name/role, email or telephone/WhatsApp with country code, supplier type, sourcing location, one commodity, indicative quantity/unit and availability. Unknown quantities can be stated as unconfirmed. The form records application follow-up permission separately from marketing and carries a versioned supplier privacy notice.
2. A server relay validates the application and sends it to a service-only database function. No secret key is shipped to the browser. Applications do not create staff access, organisations, suppliers or offers automatically.
3. Staff can search loaded applications, page older applications, record contacting/awaiting-details/closed reviews, notes and dated next actions. The original submission and every review version remain readable to authorised staff.
4. After recording contact/identity checks, staff deliberately choose a distinct company or a matching existing company. Conversion creates a **submitted, unqualified supplier**, including phone-only contacts. Existing supplier duplicates require reconciliation and closure with the existing reference, not automatic merging. Supplier qualification and lot evidence remain separate later steps.

## Controls and tests

- Exact UUID + payload retries return the same receipt; changed-payload replay is rejected. Concurrent retries and stale reviews are tested against real PostgreSQL/PostgREST in CI.
- A timeout never claims confirmed delivery. The browser keeps only a pending reference and payload fingerprint in session storage. Retry uses the same reference. It blocks changed details while the outcome is uncertain, with a contact-us route for reconciliation.
- Source and privacy version are assigned by the relay; campaign fields are applicant-supplied attribution, not proof of identity or verified acquisition history.
- No public application reads, no public RPC execution, no direct staff or relay table writes, staff-only RLS, editor checks, version checks and immutable history.
- Relay default is disabled. It requires the fixed Foods project, a server-side secret and a writable private rate directory outside the document root. Missing/corrupt controls fail closed. One bounded file limits requests to eight per IP per hour and 100 globally per day, including retries, with keyed IP hashes and no application contents. No paid CAPTCHA/service added. A bot can still exhaust these quotas; monitor before considering stronger controls.
- No upload, bank details, outbound notification, marketing subscription or real prospect is created by tests.
- Protected preview includes the form as a **non-submitting demonstration**. Its staff review queue connects to the Foods staging database only after the pinned migration and fresh encrypted backup succeed.
- CI checks Node/PGlite/DOM tests, PHP relay boundaries with network-disabled curl stubs, Chromium mobile/desktop journeys, actual PostgreSQL HTTP concurrency and a disposable encrypted restore including both application tables. These do not prove recovery from the owner's actual hosted archive.

## Activation boundary

Public intake is not activated by this increment. `SF_SUPPLIER_INTAKE_ENABLED` defaults off; the production website is not deployed. Activation still needs coverage of the current supplier/application schema in an actual archive restore (the owner passed the historical buyer archive on 10 December), private hosting configuration, a published notice matching the final handling arrangements, and a single labelled end-to-end relay receipt reconciled against the staff queue. The current protected preview does not require another staff account or any public access to the database.

Unresolved contact identity differences are deliberately left for staff reconciliation. Duplicate business names do not establish the same legal identity. Existing buyer intake still requires email. Closed application retention review is manual; no timed deletion job is installed. This increment does not claim a verified supplier, qualified lot or profitable trade.

## Deployment evidence

Deployed source: `b0a030e83aabf5d690d1b19d827ed53cfcee9fc6`. [Full CI 48357026621](https://github.com/bienosie/staurus-foods/actions/runs/48357026621) and [hosted commissioning 48357026645](https://github.com/bienosie/staurus-foods/actions/runs/48357026645) passed on 9 December 2026. [Open the protected form preview](https://preview.staurusfoods.com/crm-b0a030e83aabf5d690d1b19d827ed53cfcee9fc6/supply.html) or [Trading desk](https://preview.staurusfoods.com/crm-b0a030e83aabf5d690d1b19d827ed53cfcee9fc6/).

Validation passed: 48 Node/PGlite/DOM tests, 42 CRM Python tests, 31 site/transport Python tests, eight actual PostgreSQL/PostgREST tests, Chromium mobile/desktop journeys, and an exact disposable restore across 18 tables. The initial CI run caught a test-harness guard that detected its own curl stub; it was corrected to check the loaded extension. The deployment gate stopped that failed source before any hosted change.

A fresh 485,143-byte owner-key-encrypted archive was saved privately and checksum-verified before migration. Hosted SQL rehearsal passed relay-only intake, phone-only conversion, duplicate replay, stale edits, viewer/disabled denial and unchanged Admin access. Synthetic writes and role changes rolled back; buyer/supplier counts were unchanged. The new 15-file protected bundle passed anonymous denial, authenticated HTTP access, exact bytes and security headers. No production website deployment or public relay activation occurred.

The connected Edge browser was unavailable when opening the final preview. This is not a claim of a new owner-session walkthrough. [Machine-readable evidence](evidence/supplier-application-staging-2026-12-09.json) separates hosted SQL, protected HTTP, disposable CI and still-pending public/owner-session checks.
