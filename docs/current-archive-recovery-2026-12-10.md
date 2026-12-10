# Current managed archive recovery result

**Status: owner-reported PASS on 10 December 2026.** The owner ran the checksum-verified `Test-Foods-Recovery.ps1` against `Staurus-Foods-Backup-2026-12-10.dump` and supplied the successful terminal output: **PASS: complete archive restore and local SQL permission checks. Temporary test changes rolled back.**

The archive was decrypted locally with Kleopatra. The private key and passphrase did not leave the owner's PC. The script SHA-256 was checked before execution: `11247a2a30c127afd935daab2c514ec4d6605bbdd03e10f6e0efc5d2ddd228a5`. The reported aggregate filename is `foods-recovery-test-ed2994b6cf7048c38ddb66d680acb0a3.json`. Neither that report nor the archive contents was independently inspected here.

This closes the selected current archive's isolated local restore rehearsal on owner-supplied evidence. It does not establish replacement managed Supabase recovery, global-role/password recovery, source comparison or Storage-file recovery. The separate hosted browser-form test remains blocked by hosting Security Verification.

## Archive and temporary download

The original encrypted backup from commissioning run `48505637508` is retained in private hosting storage: 527122 bytes, SHA-256 `401a757a9df424353ff9ba8c226e5802a66b99cbc1bdbd0c08331196b6a7787f`. [Download commissioning 48508664411](https://github.com/bienosie/staurus-foods/actions/runs/48508664411) verified the actual authenticated download against that checksum and denied anonymous access. No public workflow artifact contains the archive.

[Cleanup run 48530113118](https://github.com/bienosie/staurus-foods/actions/runs/48530113118) removed the temporary download page after the owner's PASS and reverified the retained private archive checksum. Its implementation passed [full CI 48530112914](https://github.com/bienosie/staurus-foods/actions/runs/48530112914). The old download link is retired. Cleanup validates every remaining file before deleting anything, removes the download handler first and authentication last, rejects changed files and symlinks, and rechecks the original encrypted archive before and after. It does not delete the backup or modify the live database. The exact result is recorded in [the evidence receipt](evidence/current-recovery-download-2026-12-10.json).

Public intake remains closed. Payment processing remains manual. The next technical step is the normal-browser supplier submission walkthrough, not another repetition of this successful archive test.
