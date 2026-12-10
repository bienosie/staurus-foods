# Supplier intake: configuration and daily review

Current status: **public supplier registration is open** at [staurusfoods.com/supply.html](https://staurusfoods.com/supply.html), following Stephen's explicit approval on 10 December 2026.

Owner: Stephen, confirmed 10 December 2026. The immediate objective is a contactable, evidence-backed supplier or buyer with a useful commodity offer or written requirement and a dated next action. Payment arrangements remain manual. A passing system test does not establish a genuine counterparty.

## Permanent configuration

The preparation workflow installs `private-auth/foods-supplier-live/config.json` outside both public document roots on the existing Foods hosting account. Its directory and rate directory use mode 0700; the configuration uses 0600. The existing Foods server key comes from the encrypted GitHub environment. It is never printed or committed. The key is a privileged project key, so only the PHP service and authorised administrators should access this directory.

Preparation sets `enabled` to the JSON boolean `false`. It refuses an existing configuration unless the bytes, permissions, empty rate directory and canonical paths match exactly. It cannot replace an enabled configuration or silently rotate credentials. It changes no public website file, calls no database and adds no service subscription. If a new installation fails, only paths created by that attempt are removed.

The prepared PHP handler reads this fixed configuration path. It refuses malformed data, another project, a publishable key, loose permissions and symlinks. A valid disabled configuration overrides an environment enable flag. Existing environment-only tests remain supported when the private directory is absent; without any enabled configuration, registration stays closed. The initial preparation did not replace the hosted handler. The subsequent paused release now includes and verifies it, as recorded below.

The configuration contains no counterparty records. Recovery requires the code and a current server credential stored through the same private installation route, not publication of this file or inclusion in a public release bundle. Database backups and the owner recovery key remain separate.

## Stephen's daily queue

During initial intake, Stephen opens Supplier applications each working day. This is a working target, not an advertised response guarantee. No automated email or WhatsApp notification has been commissioned. The queue is the receipt record. App search and counts cover loaded records only; use Load older applications when needed.

| Step | Record and decision |
| --- | --- |
| Triage | Confirm the submission reference, commodity, country, source, contact route and application follow-up permission. Exclude TEST ONLY fixtures. Check obvious duplicates before creating another organisation. |
| Establish contact | Use the supplied route for the application discussion. Record when contact succeeded, who responded and their claimed role. A working telephone number alone does not verify a company. |
| Check identity | Ask for the legal/trading name and registration details where applicable. Record the source actually consulted and any differences. Do not mark an issuer check as completed merely because a document was received. |
| Create supplier for review | Save the staff review, check existing companies and deliberately choose the correct identity. Convert only after establishing contact and recording the identity review. Conversion creates an unqualified supplier, not a purchase commitment. |
| Understand supply | Start with one commodity. Capture location, grade/specification, units, lot or batch reference, available stock versus ongoing capacity, availability dates, packaging, MOQ and any price basis. Unknown values remain unknown. |
| Collect evidence | Record what each document, source, inspection or sample supports, who checked it, when, its expiry and its limitations. Keep document references in approved private storage. The registration form does not accept identity or bank documents. |
| Decide and follow up | Request missing evidence, qualify only for a stated scope, suspend or reject with reasons. Set the responsible next action and review date. Recheck availability and evidence before any trade discussion. |

For each claim distinguish: self-declared; document seen; confirmed with issuer or an independent source; physically inspected or sampled. These are evidence descriptions, not automatic numeric scores. Record them in the existing evidence outcome/scope/notes fields. Business identity, lot quality and current stock each need their own support.

Buyer enquiries use the same discipline: establish company/contact identity and record the buyer's actual written commodity specification, quantity and unit, intended use, destination, timing and documentation needs. Separate mandatory requirements from preferences. Record source and follow-up date. Do not infer that an importer needs new supply or is committed to buy.

## Exception handling

| Situation | Stephen's action |
| --- | --- |
| Applicant reports no confirmation | Ask for the displayed reference. Search/reconcile it before requesting a new application. An uncertain response can follow a committed insert. Retry the original details and reference. |
| Duplicate or conflicting company identity | Keep the records separate until reviewed. Record the related application/company reference in the review notes. Do not silently merge identities. |
| Incomplete or unverifiable claim | Mark the missing evidence and next action. Do not grant qualification simply to clear the queue. |
| Rejected or closed application | Record why, stop the relevant follow-up and retain the audit trail. Closure is not deletion. Do not use closed test fixtures in prospect totals. |
| Correction, deletion or contact objection | Log the request, verify the requester proportionately and stop inappropriate follow-up. Handle deletion and retained audit/backups deliberately under the agreed retention policy; do not promise that closing a record erases it. |
| No staff cover | Keep intake paused until a reviewer is available. No alternate reviewer has been appointed. |
| Failure or suspected abuse | Pause intake, preserve submission references, inspect the failed checks and reconcile receipts before resuming. Rate limits are eight attempts per source address per hour and 100 total per day; shared networks can affect genuine applicants. |

## Release and rollback

Completed evidence includes the controlled hosted browser receipt, staff review, temporary-file cleanup, access tests and owner-reported current archive restore. The reviewed narrow release, hosted configuration checks and rollback rehearsal are complete. Public activation was approved and completed as recorded below.

Before opening: Stephen should have access to the queue, a daily review routine, the agreed three-month retention review and a verified route for handling requests sent to `info@staurusfoods.com`. Confirm the notice reflects actual access and hosting. No alternate reviewer, automatic alerts, deletion automation or identity-document uploads are implied.

The operational pause is `enabled: false` in the private JSON configuration, written atomically with mode 0600 by an authorised operator. The handler must then return a non-success unavailable response before database access. Keep the key private. Roll back public files only from a checksum-verified prior release; do not roll back the database to erase applications. Confirm receipt reconciliation and review staffing before reopening.

No paid campaign, bulk outreach, payment processor, escrow or procurement automation is part of this increment. Evidence and configuration readiness are recorded separately from public release approval.

## Prepared installation result

Source `114ffcd17101efd6b7157e8d6a9e6c2bc6e65aa6` passed [CRM checks 48543189577](https://github.com/bienosie/staurus-foods/actions/runs/48543189577) and [static-site checks 48543189474](https://github.com/bienosie/staurus-foods/actions/runs/48543189474). The CRM suite passed 53 Node tests, 60 CRM Python tests, 32 site/transport tests, real PostgreSQL/PostgREST and relay contracts, desktop/mobile Chromium and the disposable encrypted recovery exercise. Actual PHP checks verified private configuration off/on behaviour, rejection of malformed project/key/settings, unsafe permissions and a symlink.

[Private installation 48543189597](https://github.com/bienosie/staurus-foods/actions/runs/48543189597) passed on 10 December at 12:13 UTC. It read back the exact private configuration bytes and permissions and confirmed intake disabled, no public files modified, no database access and USD 0 incremental service cost. Stephen is the confirmed initial reviewer. At this preparation checkpoint, the new PHP loader had passed isolated runtime checks but had not yet been exercised on hosting. The subsequent paused release below closes that hosted check. See [the evidence receipt](evidence/supplier-private-config-2026-12-10.json).

## Paused public release and review cadence

Stephen confirmed on 10 December that closed or inactive applications will receive a manual necessity review every three months. The first review is due 10 March 2027. This is a review of whether the records remain needed, not an automatic deletion schedule. Stephen owns application follow-up and request handling through the stated company contact route. No automated reminder or message is configured.

The five-file paused release is now hosted at `https://staurusfoods.com/supply.html`. [Release 48545273166](https://github.com/bienosie/staurus-foods/actions/runs/48545273166), source `6819370e5effa3e70a725cec273ef2f630d446a4`, passed after [CI 48545272788](https://github.com/bienosie/staurus-foods/actions/runs/48545272788). All five target files were previously absent. The rollback rehearsal removed only these newly installed files, verified the original absence, then installed and checked the paused release again. Existing website pages were untouched.

A temporary authenticated PHP probe demonstrated that the permanent private configuration overrides an environment enable flag and returns the expected paused HTTP 503 response. It loaded the fixed project and private key without exposing their values; the probe files were removed. Public GETs matched the exact static file checksums, the handler GET returned 405 and an empty POST returned the expected paused 503 without database access. The normal browser displayed the opening-soon notice with no usable submission form.

The opening/pause control is limited to the reviewed release. Opening requires a separate explicit go-live decision, a passing exact-source CI run, unchanged deployed checksums and the expected disabled private configuration. It publishes the active form before switching the private setting on. It checks only an invalid empty POST, which must fail validation before database access. A failed opening check attempts to restore the off setting and paused page; transport failures still require reconciliation rather than assuming rollback succeeded.

Pause writes the private off setting before changing the page. It refuses to overwrite an independently changed page while retaining the off setting. The pause workflow does not wait for a fresh CI run, so a failure in the test suite cannot block an operational stop. Both actions preserve the key permissions and write an aggregate private action receipt. Neither action sends mail, changes database records or enables payment processing.

## Final control verification

Source `1a948be39024d7ac052b591f5fe4d4af9422c3e7` passed [CI 48546579620](https://github.com/bienosie/staurus-foods/actions/runs/48546579620): 53 Node tests, 69 CRM Python tests, 32 site/transport tests and the existing database, browser and recovery checks. New checks cover opening/pause permission preservation, explicit opening approval, refusal of changed deployed files, return to the paused state following a failed opening check, and leaving intake off when a page changes independently.

[Hosted control 48546579837](https://github.com/bienosie/staurus-foods/actions/runs/48546579837) executed **pause only** successfully. It verified the paused public page, a rejected empty POST, private file mode 0600 and no valid application submission. This tests an idempotent pause on the already paused live configuration, not an enabled-to-paused live transition. At that checkpoint, opening and the enabled-to-paused transition had passed isolated tests, while public opening awaited the owner's decision. The subsequent approved opening is recorded below. See [control evidence](evidence/supplier-intake-control-2026-12-10.json).

## Approved public opening

Stephen explicitly approved accepting genuine supplier applications on 10 December 2026. Source `5eee4e1b0052cabeca385bca77ca659bf6bae7f9` passed [CI 48547475285](https://github.com/bienosie/staurus-foods/actions/runs/48547475285). [Opening run 48547475314](https://github.com/bienosie/staurus-foods/actions/runs/48547475314) completed at 12:38 UTC: it verified the reviewed deployed files, published the active form, switched the private setting on and read back the active public page. An invalid empty POST returned the expected validation error before database access. Configuration remained mode 0600. Additional service cost was USD 0.

The normal browser displayed the active form, required-field validation, all five campaign fields and no horizontal overflow at the observed viewport. No valid application was submitted during activation verification. The earlier controlled browser receipt and staff review remain the evidence for successful delivery, separately identified in the release record. No new genuine counterparty is claimed by this opening.

Stephen should review **Supplier applications** in the Trading desk each working day. The first quarterly necessity review is due 10 March 2027. Payments remain manual. This opening does not enable buyer website-to-CRM capture, automated outreach, paid campaigns, identity-document uploads or supplier qualification. [Opening evidence](evidence/supplier-registration-open-2026-12-10.json).
