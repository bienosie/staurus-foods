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
