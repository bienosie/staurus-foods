# Staurus Foods: Windows recovery-key setup

Prepared 8 December 2026. Stephen creates and retains this key on his own Windows PC. The private key and its passphrase never go into ChatGPT, GitHub, the website or Supabase. The backup runner receives only the public encryption key.

## 1. Install the Windows key manager

Use [Gpg4win's official download page](https://www.gpg4win.org/download.html). Install **GnuPG and Kleopatra**; the email integration components are not needed for Foods backups. No donation or paid upgrade is required. If already installed, open Kleopatra instead.

The official page currently lists version **5.1.2**. For that exact installer, its published SHA-256 is:

```text
6bd36865f951c299e559ecb891f22e19b6fa0f4dfedc596f73d259f8365408eb
```

If the installer is in Downloads, check it in PowerShell before opening it:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath "$env:USERPROFILE\Downloads\gpg4win-5.1.2.exe"
```

Compare the whole hash with the official page. A different installer version needs its own official hash. Complete the Windows installation prompts yourself.

## 2. Create the recovery key privately

In Kleopatra choose **File > New OpenPGP Key Pair** (older versions may say **New Key Pair**). Use:

| Field | Value |
| --- | --- |
| Name | Staurus Foods Backup Recovery |
| Email | info@staurusfoods.com |
| Protection | Protect the private key with a strong, unique passphrase |

Use the default modern OpenPGP key type with encryption enabled. Record its expiry date so a replacement public key can be commissioned before expiry. Enter and confirm the passphrase yourself, then store it securely in your password manager. Do not publish the key to a public key server.

## 3. Keep a recoverable private copy

Select the new key and choose **Backup Secret Keys**. Save the passphrase-protected export as `Staurus-Foods-Recovery-PRIVATE.asc` on an encrypted offline USB drive or in an encrypted password-manager attachment. Preserve the revocation certificate privately too. Verify the backup exists and that you can retrieve the passphrase. Keep a second protected copy separately from the PC. Never put the private export inside the website/repository or send it to the assistant.

The key remaining in Kleopatra alone is not enough: loss of the PC could also lose recovery access. Copying a file is not yet a proven recovery test; we will perform a harmless encryption/decryption check before any real backup is accepted.

## 4. Export the public part for backup encryption

Select the key and choose **Export**, not **Backup Secret Keys**. Save `Staurus-Foods-Recovery-PUBLIC.asc`. This file must start with `-----BEGIN PGP PUBLIC KEY BLOCK-----`. If it says `PRIVATE KEY`, keep it private and redo the public export.

Open the key's details and record the complete **fingerprint**. The public file and full fingerprint are safe to share with the assistant. They will be validated together before the public key is installed in the backup configuration.

## 5. Confirmed progress and next recovery check

On 9 December 2026 Stephen confirmed the full fingerprint `4167 2C04 7BD7 DA36 71AF FEEE CDB1 41BA 8F4E 306E`, successfully decrypted the harmless challenge, and confirmed a separate protected secret-key backup. The database password now works and the first actual encrypted database export succeeded. No new key or password reset is required.

The actual archive is `Staurus-Foods-Backup-2026-12-09.dump.gpg`, 433,620 bytes. Its ciphertext SHA-256 is:

```text
de68ce9c4559127762ea3ae922d4accc7df6814006a3ea6fd3bcafc953142ddd
```

Download it to a private folder on encrypted storage. In PowerShell, use `Get-FileHash -Algorithm SHA256 -LiteralPath` with its actual local path and compare the complete hash above. In Kleopatra use **Decrypt/Verify** and select the archive. Enter the passphrase privately. Require successful decryption before inspecting the output. The absence of a sender signature is expected for this archive; the separately recorded ciphertext hash establishes which commissioning file is being tested.

Keep the decrypted `.dump` private. Do not paste or upload it, the secret key or the passphrase to chat or GitHub. Report only whether Kleopatra reports successful decryption. This step proves archive decryption, not database restoration. The next check needs an isolated compatible PostgreSQL/Supabase environment, with managed roles and extensions accounted for, before real data or access controls can be claimed recoverable.

Official references: [Gpg4win download and integrity verification](https://www.gpg4win.org/download.html), [GnuPG key-pair tutorial](https://wiki.gnupg.org/Gpg4win/Tutorials/KeyPairCreation), [Gpg4win certificate creation](https://gpg4win.org/doc/en/gpg4win-compendium_12.html).

## Local restore runner

The owner-controlled local runner is documented in [recovery-test/README.md](recovery-test/README.md). It uses the existing Docker Desktop engine, mounts the selected decrypted archive read-only and restores it in a disposable container with networking disabled. The archive and private key remain on the PC. Synthetic CI package checks are separate from the still-pending test of Stephen's actual archive.
