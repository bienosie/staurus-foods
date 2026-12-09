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

Public intake is not activated by this increment. `SF_SUPPLIER_INTAKE_ENABLED` defaults off; the production website is not deployed. Activation still needs the actual hosted-backup restore rehearsal previously deferred by the owner, private hosting configuration, a published notice matching the final handling arrangements, and a single labelled end-to-end relay receipt reconciled against the staff queue. The current protected preview does not require another staff account or any public access to the database.

Unresolved contact identity differences are deliberately left for staff reconciliation. Duplicate business names do not establish the same legal identity. Existing buyer intake still requires email. Closed application retention review is manual; no timed deletion job is installed. This increment does not claim a verified supplier, qualified lot or profitable trade.

## Deployment evidence

Pending full CI and protected hosted commissioning. Record the exact tested/deployed source and checks here after the workflow completes. Preserve failures and corrections accurately; do not describe a local test or fixture as a hosted owner-session test.
