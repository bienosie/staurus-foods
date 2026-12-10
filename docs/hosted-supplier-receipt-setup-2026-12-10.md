# Protected hosted supplier receipt

The owner has signed into the correct Staurus Foods Supabase dashboard. General Settings identifies `info@staurusfoods.com` as its owner. The project is healthy, London region, on the Free plan. The owner explicitly approved copying the existing modern server key into the encrypted GitHub environment and its temporary use on private CloudNext hosting. The secret was saved without printing its value, and no new key was created.

## Prepared action

With the owner's specific approval, copy the existing Foods server key into the encrypted GitHub Actions environment secret `FOODS_SUPPLIER_SERVER_KEY` in this repository's `foods-backup` environment. The reviewed workflow may pass it over pinned SFTP only to a mode-0600 PHP configuration file inside a unique mode-0700 directory under the existing CloudNext `private-auth` directory, outside both web roots. It must never enter Git source, public assets, chat, logs or an uploaded artifact. This is a privileged project key, not a limited browser key. GitHub settings access and the encrypted secret entry were verified.

The workflow is inactive on ordinary commits. After explicit approval and confirmation that the secret is saved, an activation commit touching the workflow and containing `[foods-relay-approved]` is required. The exact source must pass the full CRM suite before the hosted job starts. There is no scheduled invocation, paid service, public intake release or database migration.

## What runs

1. Read the fixed Foods database over verified TLS with database writes disabled. Confirm the active owner remains Admin and the named test application does not already exist.
2. Create a unique preview directory and private directory. Use a temporary random HTTP Basic credential only for this disposable test, independent of the owner's preview password. Its password hash is held in a separate mode-0644 file in the existing private-auth root so Apache can read it. The API key stays in its own mode-0700 directory and mode-0600 file. Neither file is in a document root. Verify anonymous denial and authenticated access before uploading any API key. An access failure stops before secret deployment.
3. Upload the unchanged production handler and a test-only wrapper. The wrapper expires after ten minutes, admits only one UUID and a fixed explicitly labelled synthetic payload, and allows only the predetermined quantity change for the conflict test. Direct HTTP access to the underlying handler is denied. The production origin restriction is unchanged.
4. Send the test payload twice, expecting one reference, then test a changed replay expecting conflict. No email is sent. Only one pending application is expected; this is not a genuine supplier, stock, qualification, order or payment.
5. Remove the private configuration, rate file, temporary authentication file, handler, wrapper and directories. Cleanup attempts the public endpoint removal even if a private-file removal fails. Unexpected files and symlinks are not followed or recursively deleted. A cleanup failure fails the run and requires inspection of that exact run directory. Abrupt runner termination can also require manual cleanup; the wrapper's expiry is defence in depth, not proof of deletion.
6. Read back the named application using a read-only database connection. Verify the source, phone-only contact, application-follow-up permission, one history entry, pending status, unchanged buyer/supplier counts and unchanged owner Admin access. Keep the labelled application for the owner's subsequent staff review walkthrough. Do not delete audit/history records to hide a test.

This tests the real hosted PHP/cURL/TLS and Supabase key gateway, but is not a browser form test or an owner-session review. Those require separate observed results. The current managed archive restore and public release remain separate; the earlier owner's successful restore covers the historical buyer archive.

## Validation

Five focused tests cover wrong-target/unapproved execution, rejection of malformed keys, symlink-safe cleanup, cleanup following private-file failure, and actual PHP wrapper expiry/payload boundaries. All five passed in CI, including actual PHP execution. Full source `3556ac184900fcfb38e18bf7db2d0ccb4266e829` passed [run 48500531135](https://github.com/bienosie/staurus-foods/actions/runs/48500531135): 53 Node tests, 47 CRM Python tests, 31 site/transport tests, nine real PostgREST contracts, actual-component relay tests, Chromium and exact encrypted restoration of 20 disposable tables. The protected hosted workflow was correctly skipped ([48500531264](https://github.com/bienosie/staurus-foods/actions/runs/48500531264)) because activation has not been authorised. An initial workflow-context validation error was corrected before this passing source; no hosted job ran.


## Hosted result and staff walkthrough

[Hosted run 48504595458](https://github.com/bienosie/staurus-foods/actions/runs/48504595458) succeeded on source `3a0cd8a41410e07d67e5b15820470517597d3e6a`, after full CI [48504595505](https://github.com/bienosie/staurus-foods/actions/runs/48504595505). The same payload received HTTP 200 twice with one reference; changed replay returned 409; anonymous requests returned 401 and direct/invalid-origin requests were denied. Read-only database reconciliation proved exactly one pending application, preserved source/contact permission and no supplier creation by intake. All temporary public/private files, including the API key file and Basic-auth hash, were removed.

The owner Admin session then opened that exact receipt, saved an explicitly simulated contact/identity review, checked company matches and converted it into an unqualified supplier. Three application-history versions recorded the owner actor. The supplier had no offers or evidence and no qualification scope. It was then marked Rejected with an explicit TEST ONLY / do not contact or trade reason. Refresh and reopen confirmed that final state and two supplier-history versions. No genuine prospect, email, order or payment was created.

The live phone-only walkthrough exposed a small display defect: missing email rendered as `null` in the supplier detail and linked-contact labels. The next private preview changes this to “Email not provided”; data remains unchanged. The historical application follow-up remains part of the conversion audit trail; the rejected fixture has an explicit completed-review reason and review timestamp.

Earlier stops were reconciled before retrying. The pooler required an explicit read-only transaction. Apache could not read the temporary password hash from the PHP-only private directory, so the hash moved to a separate readable file outside web roots while the API key retained its private permissions. No earlier test application remained and cleanup was verified. See `docs/evidence/hosted-supplier-receipt-2026-12-10.json`.
