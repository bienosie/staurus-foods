# Buyer intake operations

Staurus Foods Limited, 52 Awolowo Road, Ikoyi, Lagos, Nigeria. Stephen initially owns review, with internal tasks assignable to authorised colleagues. Closed/inactive applications receive a manual necessity review every three months. The first operational task is due 10 March 2027. Payments and commercial commitments remain manual.

**Current status: buyer capture is open**, verified on 10 December 2026 at 19:44 UTC, at https://staurusfoods.com/enquire.html. Supplier registration remains open at https://staurusfoods.com/supply.html. The earlier paused checkpoints below are retained as release history; they are superseded by the activation result at the end of this report.

## Paused public release

Source `23842b925b4c9c4d30d5c8fc20bed2ad71462c88` passed full CRM CI [48617564353](https://github.com/bienosie/staurus-foods/actions/runs/48617564353). The narrow [paused deployment 48617564491](https://github.com/bienosie/staurus-foods/actions/runs/48617564491) succeeded on 10 December at 18:36 UTC. Six files were deployed: buyer form, buyer privacy notice, shared navigation/form JavaScript and three PHP files. The form remains visibly paused at this checkpoint, and POST returns 503 before database or email access.

Exact private rollback copies were verified before deployment. The release installed the paused files, checked hosted responses, restored the original files byte for byte, and installed the paused release again. Existing supplier files and private configuration were verified unchanged and enabled. The Cloud Browser displayed the pause message and the published buyer notice with the confirmed address and review interval. See [the release evidence](evidence/buyer-paused-release-2026-12-10.json).

## Review workflow

1. Check **Buyer applications** each working day. A submission is a claim, not a verified company, order or payment.
2. Review source, contactability, company identity, commodity requirements and intended destination. Record the next action and date. Do not send passwords, bank details or identity documents through the public form.
3. Assign a follow-up task to an existing active Editor/Admin when delegating. Assignment does not create access or send a message to that colleague.
4. Before conversion, deliberately choose or create the company/contact and record the checked identity. Matching names or emails are not sufficient to merge identities. New companies remain unverified.
5. Close spam, irrelevant and synthetic applications with a reason. Do not include them in qualified buyer counts. Review continuing necessity every three months; there is no automatic deletion.

## Receipt, notification and uncertainty

The database reference is the receipt. Email is a secondary alert to `info@staurusfoods.com`; an accepted email transport call does not prove inbox delivery. Retrying the same details with the same reference returns the same application. Changed details with the same reference are rejected. Duplicate alerts can occur on a successful retry.

After an unconfirmed response, ask the sender to retain the reference and retry the same details. Staff should locate and reconcile that reference before requesting a new submission. Browser retry storage contains a random reference and fingerprint, not the field contents; changing devices or clearing/closing the tab can lose it. A second submission with a different reference still needs human duplicate review.

## Release controls and scope

Private buyer settings are separate from supplier settings. Neither the public browser nor repository receives the server key. The hosted receipt test uses a ten-minute, Basic-authenticated temporary route restricted to one labelled synthetic payload and request ID. Production PHP files are copied unchanged. It attempts notifications only to the existing Staurus inbox, retains original source and receipt history, and closes the synthetic application without conversion after database verification.

Activation must require the private paused-release receipt, exact matching public files, a successful hosted receipt reconciliation, and a fresh full CI pass for the activation source. The control rehearses open, pause, reopen. A failure returns the buyer setting to disabled. An emergency pause writes the disabled setting before inspecting the public page or release evidence. If a page has changed independently, it leaves those bytes untouched and reports that manual reconciliation is needed.

No new paid service, automated outreach, marketing subscription, payment processor or procurement automation is introduced. The existing Free Supabase and private encrypted hosting backup arrangement is retained. Database keep-alive is best effort. Earlier archive restoration evidence does not certify replacement managed Auth/Storage service recovery.

## Hosted receipt result

Source `1abed707d9196450d1eec87cab702dfaa8c187cd` passed [full CI 48619770161](https://github.com/bienosie/staurus-foods/actions/runs/48619770161) and [hosted receipt run 48619770287](https://github.com/bienosie/staurus-foods/actions/runs/48619770287). The unchanged hosted PHP service and actual Supabase gateway accepted one synthetic application, returned the same reference on an exact retry, and rejected a changed replay with HTTP 409. Database verification found exactly one original application/history entry. The commissioning script closed it through the staff review RPC, adding a clearly labelled automated test review. No organisation, contact, supplier or sales enquiry was created. Admin access was preserved.

Synthetic request: `dba530f7-04fc-448c-8244-d4aad9495d44`. Application: `bb44127e-0609-40a2-90f4-88b548b52fcf`. Status: Closed, version 2. No commercial follow-up. Source and original claims remain in the audit history. The synthetic email is `buyer@example.invalid`; the handler attempts alerts only to the existing company inbox, not that address. Inbox delivery was not verified.

The first two attempts stopped at the temporary Basic-authentication guard before uploading the handler or submitting data. Both prior runs were checked for absence of records and temporary directories. Apache needed the temporary password-hash file in the established private-auth parent, outside the owner-only PHP credential folder. The corrected run verified anonymous 401, authenticated 200, direct-handler denial, origin/payload restrictions, cleanup and unchanged public intake settings. All temporary files were removed. [Evidence](evidence/buyer-hosted-receipt-2026-12-10.json) and aggregate private evidence were saved beside the paused release.

## Remaining evidence at this checkpoint

The public buyer route remains paused. Activation and its live open/pause/reopen check are prepared but have not run. Signed-in owner review of the new buyer/task screens remains separate from the passing CI browser, hosted relay and database role tests. No activation is inferred from a CI pass alone.

The prepared control source `d369a376fc1b7abea64966a86a559636502533c8` passed [CI 48620588579](https://github.com/bienosie/staurus-foods/actions/runs/48620588579): 79 Node tests, 87 CRM Python tests, 42 site/PHP tests, nine database HTTP contracts, buyer/supplier/task integration, mobile/desktop Chromium and the encrypted disposable restore. The activation workflow was deliberately skipped because the commit did not request opening. [Readiness evidence](evidence/buyer-activation-ready-2026-12-10.json) distinguishes tested control code from a hosted live-toggle result.

Cloud Browser could view the public buyer page and notice but could not open the protected staff preview: `ERR_INVALID_AUTH_CREDENTIALS`, followed by a browser URL-policy denial on observation. No password or security workaround was attempted. Stephen was asked to confirm the closed synthetic buyer application and quarterly task in his existing signed-in desk. Once that check passes, trigger the reviewed control workflow with `[foods-buyer-open]` on a deliberate workflow-file update, wait for exact-source CI and the hosted result, and verify the public form. `[foods-buyer-pause]` provides the corresponding pause action without requiring an opening CI pass. Neither marker should be used casually in a commit.

## Staff-session check completed

On Stephen's instruction to proceed, the connected Edge browser became available. The existing saved staff sign-in succeeded through the ordinary form, showing Admin access. No password was extracted or changed. The browser displayed the single closed synthetic buyer application, the exact reference `dba530f7-04fc-448c-8244-d4aad9495d44`, preserved original claims/campaign and both history versions. The buyer-desk conversion button was disabled on the closed test. The quarterly task displayed Stephen's account, 10 March 2027, open status, three-month recurrence, assignment controls and original history. Only Stephen currently appeared as an eligible colleague; delegating to somebody else requires that person's authorised staff account to exist first. No task or application was changed in this walkthrough.

The owner-session gate is now satisfied. The next commit deliberately requests activation, with exact-source CI and hosted evidence gates still enforced. Activation is not complete until the workflow and public form checks succeed.

## Activation completed

Source `999d210ebdbb0e84e56bbd791d9f296bb78f5348` passed [full CI 48631289432](https://github.com/bienosie/staurus-foods/actions/runs/48631289432). [Activation 48631289363](https://github.com/bienosie/staurus-foods/actions/runs/48631289363) then verified the reviewed public bytes, private release/hosted-test evidence, enabled buyer capture, paused it, and reopened it successfully. Empty submissions were rejected; the control made no valid application submissions. Supplier files and private configuration stayed unchanged.

The connected Edge browser displayed the active public buyer form with the fresh versioned script `assets/main.js?v=f18897157c12` and no captured console errors. It also displayed the open supplier form. No further synthetic application was submitted during this read-only public check. [Opening evidence](evidence/buyer-registration-open-2026-12-10.json) links the exact source, checks and limits.

This completes the supplier/buyer onboarding release. Daily work is now to review genuine applications, establish contact and identity, collect supplier lot evidence and written buyer requirements, record a dated next action and assign follow-up where appropriate. Stephen remains the initial owner. Only his account currently appears in the eligible colleague list; another colleague must have an authorised staff account before a task can be delegated to them. Marketing campaigns, automated matching, finance automation and genuine trading outcomes are not implied by completion of this release. Incremental service cost remains USD 0.
