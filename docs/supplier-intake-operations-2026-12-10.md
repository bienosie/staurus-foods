# Supplier intake: configuration and daily review

Owner: Stephen, confirmed 10 December 2026. The immediate objective is a contactable, evidence-backed supplier or buyer with a useful commodity offer or written requirement and a dated next action. Payment arrangements remain manual. A passing system test does not establish a genuine counterparty.

## Permanent configuration

The preparation workflow installs `private-auth/foods-supplier-live/config.json` outside both public document roots on the existing Foods hosting account. Its directory and rate directory use mode 0700; the configuration uses 0600. The existing Foods server key comes from the encrypted GitHub environment. It is never printed or committed. The key is a privileged project key, so only the PHP service and authorised administrators should access this directory.

Preparation sets `enabled` to the JSON boolean `false`. It refuses an existing configuration unless the bytes, permissions, empty rate directory and canonical paths match exactly. It cannot replace an enabled configuration or silently rotate credentials. It changes no public website file, calls no database and adds no service subscription. If a new installation fails, only paths created by that attempt are removed.

The prepared PHP handler reads this fixed configuration path. It refuses malformed data, another project, a publishable key, loose permissions and symlinks. A valid disabled configuration overrides an environment enable flag. Existing environment-only tests remain supported when the private directory is absent; without any enabled configuration, registration stays closed. The current hosted handler is not automatically replaced by this preparation.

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

Completed evidence includes the controlled hosted browser receipt, staff review, temporary-file cleanup, access tests and owner-reported current archive restore. Public activation still needs a reviewed narrow release of the supplier page, notice, assets and handler, with public intake enabled only after the deployed configuration and rollback have been checked. This preparation is not that release.

Before opening: Stephen should have access to the queue, a daily review routine, an agreed retention review period and a verified route for handling requests sent to `info@staurusfoods.com`. Confirm the notice reflects actual access and hosting. No alternate reviewer, automatic alerts, deletion automation or identity-document uploads are implied.

The operational pause is `enabled: false` in the private JSON configuration, written atomically with mode 0600 by an authorised operator. The handler must then return a non-success unavailable response before database access. Keep the key private. Roll back public files only from a checksum-verified prior release; do not roll back the database to erase applications. Confirm receipt reconciliation and review staffing before reopening.

No paid campaign, bulk outreach, payment processor, escrow or procurement automation is part of this increment. Evidence and configuration readiness are recorded separately from public release approval.

## Prepared installation result

Source `114ffcd17101efd6b7157e8d6a9e6c2bc6e65aa6` passed [CRM checks 48543189577](https://github.com/bienosie/staurus-foods/actions/runs/48543189577) and [static-site checks 48543189474](https://github.com/bienosie/staurus-foods/actions/runs/48543189474). The CRM suite passed 53 Node tests, 60 CRM Python tests, 32 site/transport tests, real PostgreSQL/PostgREST and relay contracts, desktop/mobile Chromium and the disposable encrypted recovery exercise. Actual PHP checks verified private configuration off/on behaviour, rejection of malformed project/key/settings, unsafe permissions and a symlink.

[Private installation 48543189597](https://github.com/bienosie/staurus-foods/actions/runs/48543189597) passed on 10 December at 12:13 UTC. It read back the exact private configuration bytes and permissions and confirmed intake disabled, no public files modified, no database access and USD 0 incremental service cost. Stephen is the confirmed initial reviewer. The new PHP loader has passed isolated runtime checks but has not yet been deployed or exercised on hosted PHP. The next narrow release must verify that disabled hosted path and the operational pause before activation. See [the evidence receipt](evidence/supplier-private-config-2026-12-10.json).
