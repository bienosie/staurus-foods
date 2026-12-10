# Public Foods database trust certificate

`supabase-root.crt` is a public CA certificate, not a credential or private key.

On 8 December 2026, the signed-in Foods project's Database Settings > SSL configuration > Download certificate linked directly to:

https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt

The downloaded certificate was inspected with OpenSSL:

- Subject/issuer: Supabase Root 2021 CA, Supabase Inc.
- CA basic constraint: TRUE.
- Validity: 28 April 2021 to 26 April 2031.
- SHA-256 certificate fingerprint: `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.

The backup connection still verifies the pinned hostname with `sslmode=verify-full`. A certificate's presence alone does not prove connection, password validity or backup recovery. Any replacement must come from the authenticated Foods dashboard or independently verified Supabase documentation, with its provenance/fingerprint reviewed and this record updated.
