# Foods access and password recovery, 8 December 2026

The owner signed into the separate Foods Supabase account. The connector still exposes only property projects, so Foods dashboard access was used. The staging project `fpseihhfrkhpbmpahqgm` was paused; it was resumed on the existing Free plan, without an upgrade. The startup period returned HTTP 521; SQL access subsequently recovered.

A read-only transaction confirmed six public CRM tables, all six with RLS; three private tables; zero enquiries; one active administrator membership; the owner's confirmed Auth email; and no anonymous grants on the CRM tables. These checks establish basic recovery of schema/access metadata, not completed Auth/HTTP commissioning or a backup restore rehearsal.

The backup dashboard still states that the Free plan does not include project backups. The encrypted export tooling remains unconfigured for hosted use.

The owner reported forgetting the Buyer desk password. Inspection found that the initial application had no recovery page, while Supabase's Site URL was still `http://localhost:3000` with no redirect URLs. No recovery email was sent into that broken flow.

## Recovery implementation

The private CRM now includes a separate password-recovery page and a sign-in link to it. It requests a reset email for the current exact protected release URL. Recovery fragments are removed from browser history before network requests; the token is validated against Supabase Auth and kept only in memory. Recovery never opens the buyer workspace. Password confirmation and a ten-minute recovery window are enforced; new passwords are sent only to the configured Auth service. HTTP redirects are rejected. The UI clears password fields before submission and signs out the recovery session after success.

The protected-preview deployment job runs only on the Foods commissioning branch, after application/database/previous-hosted-preview checks pass. It uploads a new immutable release to the fixed Foods preview root, using the existing private authentication file and pinned SFTP host key. It does not publish production, modify the authentication file or enable buyer intake. New files receive checksum and HTTP access/header verification. Partial uploads are not published automatically.

The current website SEO audit commits were merged into this branch without changing the published website.

## Commissioning still required

- Deploy and verify the recovery-enabled preview, then configure the exact recovery URL in Foods Auth. Do not use a wildcard or a property-project URL.
- Send the owner one recovery email. The owner must privately choose and submit the password, then sign into the Buyer desk. Do not ask for or record the password or recovery token.
- Complete real authenticated enquiry/sample/quotation writes, role separation, hosted backup/recovery, inbox delivery and operational/privacy checks before live intake.

This receipt records work and remaining steps; source tests do not establish email delivery or a successful owner password reset.

## Verified results and hosting blocker

- Source `dd359d7dfab108377aa73706a34b23ec2b8fd448` includes the recovery flow and safe deployment diagnostics.
- [Branch checks #37](https://github.com/bienosie/staurus-foods/actions/runs/48155518123): isolated CRM, PostgreSQL/PostgREST plus encrypted restore, and the previous protected preview's HTTP checks passed. The deployment job failed separately.
- Local verification passed all 29 Node tests, four deployment tests and the pre-existing HTTP tests; the new recovery-file HTTP test also ran in successful CI. Existing production packaging checks passed in CI.
- After database resume, the actual Auth settings endpoint returned 200 with public signup disabled. An anonymous enquiry read with limit zero returned 401/code 42501, as required. No buyer rows were read or written by these requests.
- SFTP failed with `BadHostKeyException` before authentication. The pinned server identity no longer matches the returned identity. No host-key bypass, key replacement or application upload was performed. Do not accept a newly observed key without independent verification through the trusted hosting account/provider.
- The CloudNext control panel required sign-in. The owner has been asked to sign in so the hosting details can be verified or the reviewed bundle can be uploaded through the file manager.
- The recovery URL configuration remains unchanged. No reset email was sent, no password changed and no live CRM intake enabled.
