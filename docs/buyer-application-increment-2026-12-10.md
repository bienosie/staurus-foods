# Buyer review queue, 10 December 2026

## Outcome and release position

The proposed buyer website route now records an immutable claim in a private review queue. Public submission cannot create a company, contact or sales enquiry, and cannot attach itself to an existing verified company. Staff establish contact, record a review, select or create the company deliberately, and explicitly select an existing contact where an email matches. Only then does a new enquiry enter the buyer desk.

This increment is source and disposable-test work. It has not been migrated to managed Supabase or deployed to hosting. Supplier registration remains open; buyer website-to-CRM capture remains disabled. Existing public email-only behaviour remains in place. Payments are manual, and there is no marketing consent, credit approval or procurement authority implied by a submission or conversion.

## Four stages to buyer launch

1. **Review queue and deliberate identity checks:** implemented in this increment; full CI evidence recorded separately. Deployment is included in commissioning below.
2. **Private configuration and abuse controls:** separate buyer enable/pause setting, fixed Foods project, private bounded rate storage and existing email notifications. Do not modify the enabled supplier setting.
3. **Buyer processing notice and operating procedure:** accurately describe the review queue and handling of buyer data before accepting it. Establish review ownership and follow-up; do not silently reuse the supplier retention decision for a new dataset.
4. **Commissioning and activation:** verify a fresh recoverable backup, apply the additive migration, deploy a protected staff preview and paused public buyer bundle, complete a labelled browser submission and staff readback, verify rollback/pause, then activate the reviewed release. Preserve genuine records and separately identify all synthetic fixtures.

These are launch stages, not four additional software features. Public supplier onboarding is already available. A successful system launch does not establish a genuine buyer, verified lot or profitable trade.

## Data and review controls

- `sf_buyer_applications` holds the original request, source/campaign, notice version and permission acknowledgement. `sf_buyer_application_history` records immutable, staff-attributed versions.
- The relay-only submission RPC returns the public request reference. Exact retries reuse it; changed replays return conflict. It does not insert an organisation, contact or enquiry.
- Staff review records contact state, notes, next action and a dated follow-up. Version checks reject conflicting updates. Closed applications must receive a further contact review before conversion.
- Conversion requires an explicit identity/contact confirmation, checked legal name and company country, evidence/limitations notes and a saved next action. A destination is never assumed to be the company country.
- New companies remain `unverified`; new enquiries start at `new`. Linking to an existing company does not change its verification state. An existing same-email contact must be explicitly selected; a same-name/country collision cannot silently merge companies. Staff-selected identity is recorded separately from the unchanged applicant claim.
- Viewer accounts can read but cannot review or convert. Anonymous and nonmember users cannot read claims. Server credentials can submit but cannot read the queue or convert it. Direct changes to queue/history records are denied to application roles.
- Review/conversion creates no quotation, sample, payment or order. Existing qualified supplier records and their evidence are not updated by buyer conversion.

The new staff tab is **Buyer enquiries to review**. Search covers the loaded page of records, with older records loaded explicitly. Applicant text is rendered as text. Logout and revoked access clear loaded claims and selection state; Viewer downgrade removes editing controls. After conversion, refresh Buyer desk to follow the resulting enquiry reference.

## Validation scope

Local Node suite: 69 tests passed, including seven buyer-application database scenarios and two staff UI scenarios. Tests cover claimed existing identities, malformed fields/permissions, no records before review, explicit company/contact selection, collision rollback, stale versions, original claim preservation, maximum note lengths, closed/reopened records, access denial, unsafe applicant text, role downgrade and logout.

The real PHP/TLS/PostgREST/PostgreSQL harness checks the private claim queue, Viewer readback, anonymous/outsider denial, staff review and deliberate conversion into an unverified company/new enquiry. Browser tests cover the actual review tab and public-form retry journey on mobile and desktop. The encrypted restore test includes the two new application tables, for 22 disposable tables in total.

Source `85875c1dcd84443f69600010d589ab6c5f64256e` passed [full CI 48559329866](https://github.com/bienosie/staurus-foods/actions/runs/48559329866): 69 Node tests, 69 CRM Python tests, 35 site/PHP tests, nine PostgreSQL/PostgREST contracts, real buyer/supplier relay integration, Chromium desktop/mobile and encrypted restore of 22 tables. [Static checks 48559329873](https://github.com/bienosie/staurus-foods/actions/runs/48559329873) also passed. The existing protected preview passed read-only checks; new buyer code was not deployed. See [the evidence receipt](evidence/buyer-application-increment-2026-12-10.json). No hosted buyer success is claimed by these tests.

## Limits and remaining decisions

Existing email alerts remain best effort after database receipt; identical retries may repeat the same referenced alert. The legacy manual `sf_create_enquiry` function is unchanged, but the proposed public relay no longer uses it. Review notes document staff assertions and evidence references; they do not independently authenticate a company or contact. A shared email address is not identity proof. Detailed document uploads, automatic scoring, paid services and automated outreach are outside this increment.

No live migration rollback is needed for this source-only increment. During commissioning, the additive tables should be retained if a buyer route is paused; do not drop a populated review queue to undo a website release. Existing supplier access and configuration must be checked after the migration and deployment.
