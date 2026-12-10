# Protected hosted supplier receipt

The owner has signed into the correct Staurus Foods Supabase dashboard. General Settings identifies `info@staurusfoods.com` as its owner. The project is healthy, London region, on the Free plan. An existing modern server secret key is available but has not been revealed, copied, replaced or transmitted.

## Prepared action

With the owner's specific approval, copy the existing Foods server key into the encrypted GitHub Actions environment secret `FOODS_SUPPLIER_SERVER_KEY` in this repository's `foods-backup` environment. The reviewed workflow may pass it over pinned SFTP only to a mode-0600 PHP configuration file inside a unique mode-0700 directory under the existing CloudNext `private-auth` directory, outside both web roots. It must never enter Git source, public assets, chat, logs or an uploaded artifact. This is a privileged project key, not a limited browser key. The current account's access to GitHub settings still requires sign-in.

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
