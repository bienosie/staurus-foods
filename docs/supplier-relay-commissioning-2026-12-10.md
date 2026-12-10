# Supplier relay commissioning

The public form, PHP relay, private application queue and staff conversion have passed bounded hosted tests. Direct hosted retry returned one receipt, and a separate normal-browser submission reached the staff queue with source/contact permission intact. Deliberate staff conversion was tested on the earlier labelled fixture. Public intake is still off. Current results are in [the hosted report](hosted-supplier-receipt-setup-2026-12-10.md). Registration must not create staff access, qualification, stock or an order.

## Work in this increment

- `crm/tests/http/supplier-relay-e2e.mjs` uses the unchanged production PHP handler and real cURL, certificate validation, PostgREST and PostgreSQL in disposable CI. A loopback TLS bridge simulates only the Supabase secret-key gateway. The managed hostname is forced to loopback before the test, and no managed credentials are available in that job. An untrusted certificate must fail delivery. It then tests phone-only input, server-assigned source, identical retry, changed replay, a committed submission whose response is lost, bounded private rate limits, staff queue reads, viewer write denial, review/history and conversion to an unqualified supplier with no invented offers. These are real component integration checks, not a hosted receipt or a test of Supabase's actual key gateway.
- `crm/scripts/supplier-hosting-probe.py` creates a temporary, HTTP-protected runtime probe only under the existing preview root. Anonymous denial is verified before PHP is uploaded. It checks PHP/cURL, verified TLS to the fixed Foods API, denial of anonymous supplier reads (zero rows requested), and only the presence/readiness of preview configuration. It returns no secret values, sends no mail, submits no application and removes its temporary files. Preview settings do not establish production settings.
- The readiness workflow is gated by successful checks for the exact source. It uses the existing pinned CloudNext host identity and existing preview credentials. No public release, paid service, secret-key creation or staff-access grant is part of this increment.

## Initial live setup checkpoint (superseded by the hosted results)

The Supabase connector currently returns permission denied for the Foods project. The connected browser redirects the project dashboard to sign-in and shows a saved Properties account. The owner must sign into the account that owns the Foods project; do not use the Properties projects or their credentials for this work.

Keep `SF_SUPPLIER_INTAKE_ENABLED` off until the controlled hosted test is ready. The server needs the fixed Foods project URL, a project server secret key held outside source/browser/logs, and a writable private rate directory outside all public document roots. The protected test should use the same handler without making the production form available to anonymous submissions. Any test-only routing/configuration must be bounded and removed after the receipt has been reconciled. Public origin checks remain exact; do not simply add preview origins to production to make a test pass.

After the private server configuration is available, verify an actual current-schema archive restore, the final notice/handling arrangements and a controlled hosted submission-to-review receipt. Payment discussion remains manual. No outreach or campaign follows automatically from a passing test.

## Evidence

Source `d1fe6123945ea00d745c0fa6b0e23219a9e31b71` passed full CRM CI [48498145337](https://github.com/bienosie/staurus-foods/actions/runs/48498145337): 53 Node tests, 42 CRM Python tests, 31 site/transport Python tests, nine real PostgREST contracts, Chromium, the new actual-component relay test, and an encrypted restore of all 20 disposable tables with exact data/access controls. The restore assertion now identifies its original supplier fixture explicitly rather than relying on unspecified row ordering.

Protected hosting readiness [48498145467](https://github.com/bienosie/staurus-foods/actions/runs/48498145467) passed: PHP 8.3.37, cURL, verified outbound TLS and anonymous supplier access denial. Preview URL/key/rate-directory configuration were absent and intake remained off. The transient probe was removed. No applications or mail were sent and no public intake setting changed. The aggregate receipt is `docs/evidence/supplier-relay-commissioning-2026-12-10.json`. The prior owner-session buyer walkthrough is recorded separately; it does not prove supplier relay receipt or supplier conversion in the owner session.
