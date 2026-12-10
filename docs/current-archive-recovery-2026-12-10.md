# Current managed archive recovery handoff

The owner reported a successful isolated restoration of the 9 December historical buyer archive. The current managed backup additionally contains the supplier, application and buyer-requirement schema. The owner subsequently reported successful isolated restoration of the current archive, as recorded below.

The prepared protected download selects only the already stored archive from commissioning run `48505637508`, with encrypted size 527122 bytes and SHA-256 `401a757a9df424353ff9ba8c226e5802a66b99cbc1bdbd0c08331196b6a7787f`. It does not create another export or move the original. The existing preview authentication protects the download; anonymous requests must receive 401. PHP reads the original ciphertext outside the web root only after rechecking its size and checksum. Download access expires after 24 hours. Temporary download files should be removed after the owner confirms receipt; the original backup must remain.

The owner downloads the encrypted file and existing `Test-Foods-Recovery.ps1`, verifies the checksums, decrypts locally with Kleopatra, and runs the script against the decrypted `.dump`. The private key and passphrase never leave the owner's PC. No public workflow artifact contains the archive. The script checksum remains `11247a2a30c127afd935daab2c514ec4d6605bbdd03e10f6e0efc5d2ddd228a5`.

Only mark archive restoration passed after the owner provides the actual PASS summary/report. A successful isolated restoration does not verify replacement Supabase Auth, global credentials, Storage files, service settings or comparison against the current source database. Payment processing remains manual and public registration remains disabled.

## Hosted result

[Download commissioning 48508664411](https://github.com/bienosie/staurus-foods/actions/runs/48508664411) passed after [full CI 48508664439](https://github.com/bienosie/staurus-foods/actions/runs/48508664439). Anonymous access was denied and the actual authenticated ciphertext download matched the pinned checksum and size. The script download matched its known checksum. The [private download page](https://preview.staurusfoods.com/recovery-download-48508664411/) expires for archive access on 11 December at 08:52:29 GMT. Existing preview username: `staurus-preview`; use the existing password, not the database or Buyer desk password.

The browser page was opened for the owner but requires preview sign-in. No decryption or restore completion is claimed. See [the evidence receipt](evidence/current-recovery-download-2026-12-10.json).

A subsequent read-only browser diagnosis identified a hosting **Security Verification** response in front of the login page. The existing preview credentials are valid in direct HTTPS. Open the link in the normal Edge window, complete any displayed verification, then sign in. This does not require resetting the database, Supabase or Buyer desk password. The archive restore remains pending until the owner runs it locally.

## Owner local restore result

On 10 December the owner pasted the command using `Staurus-Foods-Backup-2026-12-10.dump` and the successful terminal output: **PASS: complete archive restore and local SQL permission checks. Temporary test changes rolled back.** The command checked the expected script SHA-256 before unblocking and running it. The report basename is `foods-recovery-test-ed2994b6cf7048c38ddb66d680acb0a3.json`. The report and archive contents were not independently read here.

This closes the current archive's isolated local restore rehearsal on owner-supplied evidence. It does not establish replacement managed Supabase recovery, global-role/password recovery, source comparison or Storage-file recovery. The hosted browser-form test remains separately blocked by hosting Security Verification.

The temporary download is now eligible for removal. Cleanup validates all five remaining files before deletion, removes the download handler first and authentication last, rejects changed files/symlinks, and verifies the original private encrypted archive before and after. It does not delete the original archive or modify the live database.
