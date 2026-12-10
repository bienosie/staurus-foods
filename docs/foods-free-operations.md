# Foods health checks and backup cost policy

Owner instruction, 9 December 2026: keep the project active with a small script; keep backups free before the first successful deal, with a maximum backup budget of USD 5/month. A successful deal is a budget review point, not permission to subscribe or upgrade automatically.

## Cost model

- Supabase remains on the existing Free plan. No paid Supabase backup/PITR or add-on is enabled.
- `bienosie/staurus-foods` was confirmed public on 9 December. Standard `ubuntu-latest` GitHub Actions runners in public repositories are free. Both new workflows refuse to run jobs if the repository becomes private or is copied to another repository.
- Ciphertext is stored in the existing paid-for CloudNext account, outside web roots. This adds no new storage subscription. The cost claim is **USD 0 incremental service cost**, not that existing website hosting is free.
- No new backup artifacts or caches are uploaded to GitHub. Logs contain status, sizes and ciphertext checksums, not buyer records, passwords or private recovery keys.
- Daily backup storage is capped at 128 MiB, with a 10 MiB ceiling per archive and a maximum of 1,000 directory entries. A full cap stops the job for review. It cannot buy capacity, upgrade a plan or silently delete old backups. At the first archive's approximately 434 KB size, 31 copies would use about 13.4 MB; future sizes can differ.
- Keep the original commissioning backup and its independent owner copy. Scheduled backups go into a separate `private-backups/foods-crm/daily` folder, mode 0700, files 0600. No automatic expiry/deletion policy is active until recovery and retention review.
- Any proposed paid replacement must show its total expected monthly backup cost, stay within USD 5/month, and be explicitly selected by the owner. The current automation has no billing or upgrade capability. Provider prices/terms and the existing hosting allowance should be reviewed before a paid change or after the first successful deal.

## Health and schedule

The default-branch workflow runs a fixed Foods PostgREST request at 03:23, 11:23 and 19:23 UTC. It uses only the existing publishable key, asks for zero rows and requires PostgreSQL's expected `42501` permission denial. A paused project, invalid API key, redirect, unexpected anonymous success or server error fails the check. No login, buyer write or privileged API key is used.

The 03:23 run also dispatches the daily export workflow on the existing credential-authorised CRM branch. This retains the `foods-backup` environment restriction; it does not expose those credentials to main or change environment protections. `workflow_dispatch` can be triggered by the built-in GitHub token. A push changing the default-branch schedule starts a commissioning check; the manual workflow action does the same.

The daily workflow verifies the confirmed RSA hosting identity, checks whether today's verified archive already exists, then streams PostgreSQL 17's full accessible database dump straight into owner-key GPG encryption. It stores the archive and receipt privately and reads them back to verify checksums. A repeat on the same UTC day verifies the existing copy rather than creating another. Export, encryption or storage failure returns a failed Actions run, not a success receipt. Runner temporary files are removed at the end. The scheduler accepting a dispatch is not evidence that its separate backup job succeeded.

GitHub workflow failure notifications depend on the owner's account settings; no custom mail, SMS or paid monitoring is configured. Review both workflow statuses and the latest private dated receipt. Review Actions notifications and the latest successful timestamp at least weekly during build activity. A stale last success needs investigation even if no failure message arrived.

## Limits

Supabase documents pausing after low activity over seven days and states that a few daily requests usually help but do not guarantee availability. This script is a health check and best-effort keep-alive, not an uptime guarantee, and it cannot resume an already paused project. GitHub schedules can be delayed or dropped, and public-repository schedules can be disabled after 60 days without repository activity. Review the schedule if development pauses.

The export is logical, with the same omissions as the commissioning archive: global roles/passwords, managed service configuration and Storage object files. The owner reported successful isolated archive restoration and local SQL permission checks for both the historical and current archives on 10 December. See [current recovery evidence](current-archive-recovery-2026-12-10.md). Replacement managed services and live-source comparison remain unverified. No website release, buyer capture, paid advertising or commercial outreach is performed by these workflows.

## Evidence and references

The live zero-row permission probe returned HTTP 401 with PostgreSQL code `42501` on 9 December 2026. Four health tests and five daily-backup tests passed locally, including false-success rejection, redirect blocking, project/key/path binding, free-only guards, storage caps, remote corruption and same-day idempotency. 

Hosted checks completed on 9 December 2026:
- Source commit: `ff6978f186242fbb13b6ac0dd4fa26c8f1f77221`; operations merge: `cfdadb85533fe7e6a269c6d8718640b22f126d15` ([PR #4](https://github.com/bienosie/staurus-foods/pull/4)).
- [Daily export run 48242852614](https://github.com/bienosie/staurus-foods/actions/runs/48242852614) passed at 06:20:48 UTC. It created a 433,620-byte encrypted archive and verified its remote SHA-256: `aa1141dfeb35fbe803218c7a8b5c579419fb082d641d3f7d8c4a53b5f3d98cab`. The receipt reported `backup_created: true`, `remote_checksum_verified: true`, `incremental_service_cost_usd: 0` and `restore_verified: false`.
- [Default-branch commissioning run 48243088613](https://github.com/bienosie/staurus-foods/actions/runs/48243088613) passed both the live health check and the workflow-dispatch job.
- Its [dispatched backup run 48243099729](https://github.com/bienosie/staurus-foods/actions/runs/48243099729) passed. At 06:21:57 UTC it reported `already_backed_up_today: true`, `remote_checksum_verified: true` and `restore_verified: false`, confirming same-day duplicate prevention against private hosted storage.
- CRM checks 48242852468, isolated operations static/PHP checks 48243006464, and merged-main static/PHP checks 48243088622 all passed.
- The bootstrap trigger and actual downstream backup have been exercised. Future cron delivery and uninterrupted Supabase availability are not guaranteed; the owner subsequently reported successful local archive restore rehearsals, as recorded above.


- https://supabase.com/docs/guides/platform/free-project-pausing
- https://supabase.com/kb/faqs/platform/free-project-pausing
- https://supabase.com/pricing
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
- https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
