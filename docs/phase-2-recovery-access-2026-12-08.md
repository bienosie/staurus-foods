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

- Confirm receipt of the submitted recovery request. The owner must privately choose and submit the password, then sign into the Buyer desk. Do not ask for or record the password or recovery token. Do not resend until delivery status is understood.
- Complete real authenticated enquiry/sample/quotation writes, role separation, hosted backup/recovery, inbox delivery and operational/privacy checks before live intake.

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

The hosted recovery release is verified, but end-to-end owner recovery remains pending. Real buyer intake remains disabled. The pinned SFTP identity mismatch also remains unresolved for future automated deployments.
