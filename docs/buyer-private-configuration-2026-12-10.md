# Buyer private configuration, 10 December 2026

The independent buyer configuration is installed outside the public web roots with intake disabled. The installation verified that the existing supplier configuration was byte-for-byte unchanged and supplier intake remained enabled. No public file or managed database was changed, and no paid service was added. The existing public email-only buyer route remains in place until the reviewed buyer release is deployed.

## Tested controls

The proposed handler reads its own private configuration. Once that configuration exists, disabled or invalid settings stop both database capture and automatic email fallback. Supplier settings are separate. Configuration and rate files use mode 0600 inside mode 0700 directories.

The new limiter permits eight attempts per IP address per hour and 100 overall per day. It uses one locked private file, bounded to 32 KiB, storing keyed IP hashes and timestamps. It ignores forwarded IP headers. Entries older than 24 hours are pruned on the next request. Concurrent requests, invalid JSON, object-shaped history, unsafe permissions, symlinks, hardlinks and web-accessible storage were tested. A shared public IP shares the limit; these controls are not a guarantee against spam or deliberate exhaustion of the daily cap.

The initial source failed a malformed-history test because PHP decoded an empty JSON object as the same associative value as an empty array. The installation gate blocked that source and skipped installation. The corrected source explicitly checks array-shaped JSON before decoding history. All checks then passed.

## Evidence

Tested source: `a768f874e819d642da5a6c4a0547461d7545a79b`.

- [Full CI 48578510138](https://github.com/bienosie/staurus-foods/actions/runs/48578510138): 69 Node tests, 73 CRM Python tests, 42 site/PHP tests, nine database HTTP contracts, real buyer/supplier PHP/TLS/database integration and the remaining browser/restore checks.
- [Static checks 48578510107](https://github.com/bienosie/staurus-foods/actions/runs/48578510107): passed.
- [Private installation 48578510093](https://github.com/bienosie/staurus-foods/actions/runs/48578510093): passed at 15:19 UTC, after the exact source passed full CI. The safe aggregate receipt records disabled buyer intake, unchanged enabled supplier intake, private file permissions and zero incremental service cost.
- [Structured receipt](evidence/buyer-private-configuration-2026-12-10.json) records the tested and installed scope, including the blocked initial attempt.

## Two remaining launch stages

1. Finalise the [buyer notice and review procedure](buyer-privacy-and-review-draft-2026-12-10.md). Confirm the business/postal address, buyer review ownership and interval, and accurately describe actual provider and transfer arrangements. The draft is not published.
2. Commission the hosted buyer journey: verify a current recoverable backup, apply the additive buyer migration, deploy the protected staff interface and paused public bundle, complete a clearly labelled test submission and review, verify pause/rollback and supplier continuity, then activate the reviewed release.

The new buyer migration, staff interface and public handler are not yet deployed. Installing a disabled configuration does not demonstrate a hosted buyer submission. Payments remain manual; no campaign, automatic qualification or procurement action is introduced.
