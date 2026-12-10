# Foods access and password recovery, 8 December 2026

The owner signed into the separate Foods Supabase account. The connector still exposes only property projects, so Foods dashboard access was used. The staging project `fpseihhfrkhpbmpahqgm` was paused; it was resumed on the existing Free plan, without an upgrade. The startup period returned HTTP 521; SQL access subsequently recovered.

A read-only transaction confirmed six public CRM tables, all six with RLS; three private tables; zero enquiries; one active administrator membership; the owner's confirmed Auth email; and no anonymous grants on the CRM tables. These checks establish basic recovery of schema/access metadata, not completed Auth/HTTP commissioning or a backup restore rehearsal.

The backup dashboard still states that the Free plan does not include project backups. The encrypted export tooling remains unconfigured for hosted use.

The owner reported forgetting the Buyer desk password. Inspection found that the initial application had no recovery page, while Supabase's Site URL was still `http://localhost:3000` with no redirect URLs. No recovery email was sent into that broken flow.

## Recovery implementation

The private CRM now includes a separate password-recovery page and a sign-in link to it. It requests a reset email for the current exact protected release URL. Recovery fragments are removed from browser history before network requests; the token is validated against Supabase Auth and kept only in memory. Recovery never opens the buyer workspace. Password confirmation and a ten-minute recovery window are enforced; new passwords are sent only to the configured Auth service. HTTP redirects are rejected. The UI clears password fields before submission and signs out the recovery session after success.

The protected-preview SFTP deployment job is now an explicit workflow-dispatch action on the Foods commissioning branch, with both deployment and staging-verification inputs required. It runs after application, database and current hosted-preview checks pass. Automatic pushes perform verification only while the host-key mismatch remains unresolved. It uploads a new immutable release to the fixed Foods preview root, using the existing private authentication file and pinned SFTP host key. It does not publish production, modify the authentication file or enable buyer intake. New files receive checksum and HTTP access/header verification. Partial uploads are not published automatically.

The current website SEO audit commits were merged into this branch without changing the published website.

## Commissioning still required

- Complete managed editor/viewer/non-member role separation, hosted backup/recovery, inbox delivery and operational/privacy checks before live intake.
- Remove the clearly labelled synthetic commissioning fixture through the authorised cleanup procedure before commercial reporting or live capture.

This receipt records work and remaining steps; source tests do not establish email delivery or a successful owner password reset.

## Initial verification and hosting blocker

- Source `dd359d7dfab108377aa73706a34b23ec2b8fd448` includes the recovery flow and safe deployment diagnostics.
- [Branch checks #37](https://github.com/bienosie/staurus-foods/actions/runs/48155518123): isolated CRM, PostgreSQL/PostgREST plus encrypted restore, and the previous protected preview's HTTP checks passed. The deployment job failed separately.
- Local verification passed all 29 Node tests, four deployment tests and the pre-existing HTTP tests; the new recovery-file HTTP test also ran in successful CI. Existing production packaging checks passed in CI.
- After database resume, the actual Auth settings endpoint returned 200 with public signup disabled. An anonymous enquiry read with limit zero returned 401/code 42501, as required. No buyer rows were read or written by these requests.
- SFTP failed with `BadHostKeyException` before authentication. The pinned server identity no longer matches the returned identity. No host-key bypass, key replacement or application upload was performed. Do not accept a newly observed key without independent verification through the trusted hosting account/provider.
- At this initial checkpoint, the CloudNext panel required sign-in and recovery configuration was unchanged. The later successful hosting work is recorded below.


## Recovery preview deployed through verified hosting access

The owner signed into CloudNext/StackCP. The visible service matched `staurusfoods.com` and the expected home path. The SSH panel confirmed `ssh.gb.stackcp.com` and the existing GitHub public-key handle, but did not establish a replacement host fingerprint. No SFTP host key was changed or bypassed.

The exact tested source `dd359d7dfab108377aa73706a34b23ec2b8fd448` was rebuilt in a detached worktree with the existing public Foods configuration. Through the signed-in file manager, a new directory was created beneath the preview root. Its `.htaccess` was saved first, followed by the application files and release manifest. No existing preview, production file or authentication file was modified.

- Buyer desk: https://preview.staurusfoods.com/crm-dd359d7dfab108377aa73706a34b23ec2b8fd448/
- Recovery page: https://preview.staurusfoods.com/crm-dd359d7dfab108377aa73706a34b23ec2b8fd448/recovery.html
- [Verification run #40](https://github.com/bienosie/staurus-foods/actions/runs/48157527507), source `90181f10a097d31b7e1647631b40cddbfef37e19`, succeeded. `protected-staging-http` rebuilt the exact deployed source and confirmed all nine served files, including the manifest, returned 401 anonymously, 200 with existing preview credentials, and matching checksums. Apache configuration was hidden and required security headers passed. Application/PHP, database HTTP and disposable encrypted-restore jobs also passed; SFTP deployment was correctly skipped.
- The Foods Auth Site URL and sole exact redirect URL were both changed from the broken localhost configuration to the recovery page above. The saved values were observed in the dashboard; no wildcard was added.
- One `Send password recovery` request was submitted for the existing `info@staurusfoods.com` user. The button entered a disabled/loading state and subsequently returned. No definitive success or error message was captured. A subsequent audit-page read timed out, so email delivery and password reset are not claimed as verified.
- The owner was asked to check inbox/junk, use the newest link privately, and report either signed in or no email. No password or token was read or entered by the agent.

At this deployment checkpoint the hosted recovery release was verified, while owner sign-in was still pending. The subsequent result is recorded below. Real buyer intake remains disabled. The pinned SFTP identity mismatch also remains unresolved for future automated deployments.


## Owner sign-in and hosted application commissioning

The owner subsequently reported being logged in. The connected browser showed the exact recovery-enabled Buyer desk release with `Staff · Admin`, a sign-out button and a successful signed-in status. This is direct evidence of actual application Auth access, rather than a database-role simulation. The agent did not read or enter the password, retrieve the session token or inspect a recovery URL fragment.

Through the ordinary signed-in interface, the following checks passed:

1. Created and read back one unmistakably labelled synthetic hibiscus enquiry: `TEST ONLY - Foods CRM commissioning 2026-12-08`, contact `Synthetic commissioning contact`, reserved non-deliverable address `crm-check-20261208@example.invalid`, quantity `1 kg - synthetic test only`. The requirements explicitly state there is no real buyer, consent, order, shipment, payment or communication. The enquiry acknowledgement checkbox was exercised as synthetic form data, not evidence of actual buyer consent.
2. Progressed the enquiry to sample discussion and read back the activity note and timestamp in its history.
3. Saved sample `TEST-20261208-NO-DISPATCH` with zero GBP cost, no dispatch date or tracking reference; read back the stored record.
4. Confirmed quotation required-field validation blocks a missing expiry date. Saved draft `TEST-20261208-NOT-AN-OFFER` with a deliberately artificial 1 USD price, an explicit non-commercial price basis and expiry 9 December 2026; read back the record. No quotation was sent and no stock committed.
5. Closed the detail, refreshed the dashboard and reopened the enquiry. Its activity, sample and draft quotation remained visible, establishing server-backed readback beyond the immediate save response.
6. Closed the synthetic enquiry using the available Lost stage with an explicit `TEST COMPLETE` note stating it is not a lost commercial opportunity. Open enquiries, follow-ups due and won enquiries all returned to zero. Search and stage filters correctly hid the fixture when it did not match.
7. Inspected the dashboard at a 390 by 844 viewport. Buttons and filters were usable and the table provided horizontal scrolling. Restored the original viewport afterwards. This is a dashboard visual check, not a complete mobile or assistive-technology audit.

The labelled test enquiry, its associated organisation/contact, one sample, one draft quote and activity records remain in staging for controlled cleanup. Do not count the Lost fixture as commercial performance. No real buyer information, external email, new user, permission change or live capture activation was introduced.

Current milestone: administrator sign-in plus actual hosted enquiry, progression, sample and draft-quotation save/readback are verified. Managed editor/viewer/non-member sessions, session-expiry/revocation behaviour, hosted duplicate/stale-write HTTP scenarios, operational backup/restore, public form-to-inbox commissioning and final cleanup remain outstanding.


## Authorised managed-session role checks

The owner explicitly approved temporarily testing the existing Buyer desk account as Editor, Viewer and disabled, then restoring Admin. The Supabase dashboard account itself was unchanged. The baseline was checked against the owner's Auth identity: exactly one active Admin membership.

Using the existing genuine signed-in session and only the labelled synthetic enquiry:

- Editor: a stage-history note saved and read back successfully.
- Viewer: a stage write was rejected with the application's permission error; refresh still returned the labelled enquiry. The rejected note did not appear in activity history.
- Disabled Viewer: refresh returned no enquiry rows, demonstrating that the existing token did not override revoked staff membership.
- Restoration: the exact membership was returned to `admin`, `active=true`; SQL readback confirmed it, and an application write/readback succeeded afterwards.

The check used one real Auth identity with sequential membership changes. It establishes managed-session database enforcement, but not independent simultaneous staff identities, fresh Viewer/Editor login presentation or Auth-server session revocation.

A UI defect was observed: the header cached the role from sign-in, so it still said Admin while the server enforced Viewer/disabled access. Revoked access also appeared as an empty inbox. The source fix rechecks membership on dashboard/detail reads, export and permission failures, updates the badge and editor controls, and clears cached buyer data when membership is removed. Three regression tests cover downgrade display, denied writes and preventing export after revocation. All 32 Node tests pass locally. Hosting verification of this new source is recorded separately when complete.


## Corrected access display deployed and verified

- Corrected application source: `cecd08a94c7b9d107834bbe701e863ad2e1c2ec6`.
- Latest protected Buyer desk: https://preview.staurusfoods.com/crm-cecd08a94c7b9d107834bbe701e863ad2e1c2ec6/
- The signed-in hosting file manager copied the existing release content into a new directory. Its copy operation omitted `.htaccess`; the exact tested protection file was explicitly created before completing the release. Only the new directory's API, application and release manifest were changed. No existing release was overwritten.
- [Run #46](https://github.com/bienosie/staurus-foods/actions/runs/48165193989), verification source `7c292e6f2a51d3049f4dc189b5bb82d9f325d0a1`, passed the exact hosted-file checksum/access/header check, all application/PHP tests, PostgreSQL HTTP tests and disposable encrypted restore. SFTP deployment remained skipped. The previous code run #44 also passed.
- The latest sign-in page was opened successfully in the owner's browser. The original signed-in tab remains available; the new release requires a fresh private sign-in because sessions are held in memory per page. The role-change fix has regression-test and hosted-byte verification, but has not yet been repeated through a signed-in browser on this new release.
- Auth Site URL now points to the new release's `recovery.html`. Both old and new exact recovery URLs remain allowed, without wildcards, to keep existing recovery links usable.
- Final read-only SQL reported PostgreSQL `17.12`, one active owner Admin membership, one enquiry, one sample, one quote, zero website-sourced enquiries and zero saved notes from the denied Viewer attempt.

## Backup and website delivery prerequisites

The current Supabase documentation was reviewed on 8 December: managed daily backups apply to paid plans; the existing Foods Free-plan project still requires its own verified export/recovery process. No upgrade was made. The backup implementation remains prepared, not operational. PostgreSQL dump tools are absent from this executor and the pinned direct database hostname did not resolve here. This is an execution-environment observation, not a claim of a database outage. A trusted backup machine, private database credential, independently held recovery key, protected off-site storage and an isolated restore target remain to be configured. The source PostgreSQL version is now verified as 17.12.

A single website form test has been prepared, not submitted: `TEST ONLY - SF-WEB-CHECK-20261208`, Staurus Foods internal commissioning contact, `info@staurusfoods.com`, hibiscus, 1 kg explicitly marked no purchase. Its requirements exclude any genuine enquiry, order, sample shipment, stock commitment or payment. Submission would send a real notification to the company inbox. The owner has been asked to approve that specific email action; no response was available at this checkpoint. Live CRM capture remains disabled. Even if the website acknowledges submission, inbox receipt must be verified separately.

References checked: https://supabase.com/docs/guides/platform/backups and https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore . The current changelog contained no relevant breaking change requiring a change to the application's direct Auth/PostgREST calls.


## Authorised website-to-mailbox test completed

The owner approved sending the prepared test. Exactly one form submission was made through the public `https://staurusfoods.com/enquire.html` interface, using marker `TEST ONLY - SF-WEB-CHECK-20261208`, the owner's company inbox address and the previously reviewed non-commercial test content. No follow-up email or repeat submission was sent.

The website returned: “Thank you. Your enquiry has been accepted for delivery. We will review it and respond by email.” This acknowledgement was then checked independently in the signed-in CloudNext/StackCP Mail Logs, filtered to `info@staurusfoods.com` and the enquiry subject.

Verified delivery receipt:

- Recipient: `info@staurusfoods.com`.
- Subject: `Staurus Foods buyer enquiry: Dried hibiscus flowers`.
- Logged sender: `noreply@staurusfoods.com`.
- Sent at: **8 December 2026, 22:19:54 GMT**.
- Delivery status: **Delivered**.
- Detailed destination result: **Delivered to mailbox**.
- Message ID: `E1xb3XJ-00000003as0-2LY5@web183.lhr.stackcp.net`.

This proves public website submission and delivery to the company mailbox. Inbox-versus-junk folder placement and user reading were not inspected. It does not establish website-to-CRM capture, which was not enabled as part of this test.

A follow-up read-only CRM count check was attempted. The SQL editor initially retained part of the previous text and returned a syntax error before execution. The complete query was replaced with select-all/paste, exact clipboard comparison passed, and Run selected was invoked. The subsequent result read stalled and was stopped; no post-submission database count is claimed. The last successfully observed counts remain one synthetic enquiry and zero website enquiries from the earlier checkpoint. No database mutation, staff change, source change or live-capture activation was performed during this delivery test.


## Backup credential checkpoint, 23:03 GMT

The owner confirmed Gpg4win/Kleopatra installation. Recovery-key creation and private-key custody have not yet been confirmed. The database credential is stored in the separate GitHub `foods-backup` environment, restricted to the commissioning branch.

The public Supabase Root 2021 CA was obtained from the certificate link in the signed-in Foods Database Settings page. OpenSSL validated its self-signature, CA constraint and current validity; provenance and SHA-256 certificate fingerprint are recorded in `crm/config/README.md`. The backup client retains certificate and hostname validation against the dashboard-verified session pooler. The isolated client now runs as the runner user so it can read the owner-only temporary password file without extra capabilities.

[Hosted preflight #5](https://github.com/bienosie/staurus-foods/actions/runs/48182738368), source `7c2cd83b17b24c45e0e2e5bbb5962e5d07fd7799`, successfully read the password file and progressed beyond TLS validation, but returned the sanitised result **saved password rejected by Supabase**. No raw database diagnostics, passwords or buyer records were printed. The owner must check/update the stored database password privately before another authentication attempt. Do not reset the database password without checking dependent uses. No hosted dump or restore has been made.

[CRM checks #58](https://github.com/bienosie/staurus-foods/actions/runs/48182738479) passed: protected hosted files, application/PHP tests, PostgreSQL HTTP contracts and disposable encrypted restore. Automated deployment remained skipped. These successful tests do not override the failed hosted credential check.


## First actual hosted encrypted backup, 9 December 2026

This checkpoint supersedes the earlier rejected-password and unconfigured-export status. The owner updated the actual database password privately. Hosted preflight succeeded with full TLS verification and all ten required tables readable. The owner independently confirmed the recovery-key fingerprint, decrypted the harmless challenge successfully, and confirmed a separate protected secret-key backup. Only the public recovery key is in this repository.

[First hosted export](https://github.com/bienosie/staurus-foods/actions/runs/48199896468) succeeded at 00:53 UTC. PostgreSQL 17 pg_dump streamed all schemas accessible to postgres directly into encryption for the confirmed owner key. No plaintext archive was saved. The downloaded ciphertext is 433,620 bytes; its SHA-256 matches the runner receipt. A durable encrypted copy has been saved for the owner; the GitHub commissioning artifact expires after seven days. Exact evidence is in `recovery/hosted-backup-2026-12-09.json`.

This is a successful real database export, not yet a verified restore. Global roles/passwords, hosted service settings and Storage object files are outside the archive. The harmless key challenge and disposable fixture restore do not establish recovery of this hosted archive. No backup schedule or website-to-CRM capture has been enabled.

The hosting check found that Paramiko selected an Ed25519 server key although the provider-confirmed pin is RSA. RSA/SHA-2-only negotiation now enforces that existing confirmed identity without accepting a new key or SHA-1 signatures. The next check progressed to FileNotFoundError for the proposed private directory; the SFTP account home is being inspected read-only to locate the correct path. No archive has been uploaded to hosting yet.


## Protected encrypted storage verified

[Read-only SFTP inspection](https://github.com/bienosie/staurus-foods/actions/runs/48200954216) established that the SFTP account root is `/home/staurusfoods.com`, not the control panel filesystem path. `private-backups` is a real directory alongside the website roots. No host key was changed: the provider-confirmed RSA identity is verified before authentication, using RSA/SHA-2 signatures.

[Storage run 48201327482](https://github.com/bienosie/staurus-foods/actions/runs/48201327482) downloaded the successful encrypted export artifact, validated its exact project/key/run/checksum binding, and stored the ciphertext plus receipt beneath `private-backups/foods-crm`. The new directory has mode 0700 and both files mode 0600. Remote readback checksums matched. No plaintext, private recovery key, production website file or existing backup was uploaded or overwritten. Five storage tests cover private permissions, readback, no-overwrite/idempotent retries, symlink rejection, failed-upload cleanup and exact archive binding.

The first actual hosted export now has verified encrypted copies outside the database account. The remaining recovery gate is decryption and restoration of this real archive into an isolated compatible target, followed by data and permissions verification. No schedule or deletion policy is active.
