# Buyer enquiry capture preparation, 10 December 2026

Supplier registration is open. Buyer website-to-CRM capture remains disabled. This increment prepares the buyer transport and retry behaviour; it does not deploy or enable it, verify a counterparty, send an external test email or change payment arrangements.

## Problem and resulting behaviour

Previously, a database timeout could fall back to email even if the enquiry had committed. A changed replay could also be emailed after the database rejected it. A browser refresh discarded the request reference, and editing a field immediately allocated another reference.

When CRM capture is explicitly enabled, the handler now accepts only the Foods project, requires a browser-generated reference, returns that reference with recorded or uncertain outcomes, and rejects a changed replay without emailing its different details. An uncertain database result does not fall back to email. Existing email-only operation remains available while capture is disabled.

The browser retains a random reference and a SHA-256 fingerprint in session storage before transmitting. It does not store enquiry answers. Reloading and re-entering identical details reuses the reference; changing an uncertain enquiry requires staff reconciliation. The fingerprint excludes the refreshed anti-bot timestamp. Double submissions, redirects, blocked storage, corrupt local receipt state, invalid JSON and timeouts are handled without claiming capture. A first definite validation rejection permits correction, but a later rejection cannot erase an earlier uncertain attempt.

## Email and review

Existing email alerts are retained in this proposed increment. Once capture is enabled, they occur only after confirmed database receipt and contain both the submission and CRM references. Mail failure cannot undo a saved enquiry. Alerts are best effort, not evidence of inbox delivery; an exact retry can repeat an alert with the same reference. Stephen should use the private desk as the record of work, rather than count email alerts as separate prospects. No background mail service or additional cost is introduced.

The browser remains compatible with the live email-only acknowledgement. That compatibility does not make the email-only route idempotent. References are retained within the same browser tab, not across devices, cleared storage or a new independent tab. A fingerprint is not a recovery copy of the buyer's answers. Buyers who cannot reproduce an uncertain enquiry should contact staff with its reference.

## Validation

- Seven focused browser-state tests cover refresh/retry, changed details, receipt matching, malformed replies/timeouts, first versus subsequent rejection, concurrent submission, blocked/corrupt storage and legacy email acknowledgement.
- The full Node suite passed locally: 60 tests.
- Real Chromium desktop/mobile tests now exercise the actual buyer page, refresh, changed-detail block, original reference reuse, source preservation and successful reset.
- PHP runtime tests use only a local mail sink. The real PHP/TLS/PostgREST/PostgreSQL integration test checks untrusted certificates, exact retry, changed replay, a lost response after commit, mail failure and one enquiry per reference.
- Source `844fe46767d9a19b9bf9ea73ded5b421d4a66854` passed [full CI 48552693545](https://github.com/bienosie/staurus-foods/actions/runs/48552693545): 60 Node tests, 69 CRM Python tests, 35 site/transport tests, nine PostgreSQL/PostgREST contracts, real supplier and buyer relay integration, desktop/mobile Chromium and encrypted restore of 20 disposable tables. [Static checks 48552693912](https://github.com/bienosie/staurus-foods/actions/runs/48552693912) also passed. Read-only checks of the existing protected preview passed; this did not deploy the new buyer source.
- Local PHP was unavailable; local Chromium's executable was absent, and the existing GPG fixture could not initialise locally. The corresponding checks passed in CI. [Machine-readable evidence](evidence/buyer-capture-hardening-2026-12-10.json) distinguishes these results from hosted buyer commissioning.

## Remaining before public buyer capture

The subsequent [buyer review queue increment](buyer-application-increment-2026-12-10.md) replaces the proposed public relay's legacy automatic organisation match with explicit staff reconciliation. Its migration and UI remain undeployed. The results above describe the earlier transport checkpoint, not a live buyer release.

1. Resolve company identity deliberately. The legacy buyer RPC currently matches organisation name and country automatically, with country absent from this form. Public claims must not silently attach to an existing verified company or supplier. Add an unqualified review/reconciliation route before enabling capture.
2. Prepare a separate private buyer enable/pause configuration and bounded private abuse storage. Preserve the enabled supplier configuration.
3. Update the buyer privacy notice to describe the actual proposed database processing and review responsibility before activation.
4. Complete a protected hosted synthetic walkthrough, reviewer readback, source preservation and rollback checks, with no real outreach. Record the exact reviewed release before opening this route.

Payment discussions remain manual. This work adds no advertising, matching automation, payment processing or paid service.
