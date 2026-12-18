# Security, privacy and reliability

This document describes what Saathi Business actually does today and what is
still an interface or a limitation. It is not a claim of certification.

## Authentication and sessions

- Passwords are hashed with scrypt (random salt, constant-time comparison).
- Sessions are random 256-bit tokens. Only a SHA-256 hash is stored in MongoDB,
  with a TTL index on `expiresAt`. Cookies are `httpOnly`, `sameSite=lax`, and
  `secure` in production.
- Disabling a user deletes their sessions.
- Login and registration are rate limited (fixed MongoDB window, TTL-cleaned):
  20 attempts per IP and 10 per email per 5 minutes; 5 registrations per 10
  minutes per IP.
- Not implemented: multi-factor authentication and password recovery.

## Authorization and tenant isolation

- Every business page and action resolves membership on the server
  (`requireBusinessAccess`); the URL never grants access.
- Branch scope (`requireBranchAccess`) and the permission matrix (role defaults
  plus per-member overrides) gate sensitive operations.
- Master admins cannot open merchant workspaces or ledgers.

## Input, transport and headers

- Shared Zod schemas validate server-side form input.
- `next.config.ts` sends `Strict-Transport-Security`, `Content-Security-Policy`
  (self, inline styles/scripts required by Next), `X-Content-Type-Options`,
  `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`.
- Public forms and file uploads are rate limited and use a honeypot.

## Secrets and credentials

- Provider secrets (OAuth, Fonepay, S3, SMTP/SMS/push) live only in environment
  variables. They are never written to MongoDB or shipped to the browser.
- OAuth/Payment callbacks are signature verified; unsigned callbacks are
  rejected.

## Audit logging

Financial documents, returns, voids with credit notes, payment adjustments,
permission changes, payroll approval/payment, period close/reopen and platform
administration all write to `audit_events`.

## Consent-based sharing

- Supplier/retailer invoice sharing requires a mutually accepted link and shares
  an immutable invoice snapshot only.
- Saathi Customer ID linking requires the customer's billing-sharing consent;
  PAN is copied only when separately shared. No health or unrelated personal
  data is referenced.

## Data retention

- Business records are kept while the tenant is active; nothing is deleted
  automatically.
- Session documents expire through a TTL index.
- Rate-limit buckets expire automatically.
- Backups default to 14 days retention (`RETENTION_DAYS`).
- Deletion requests are handled by the platform team after legal/tax retention
  requirements are checked; this is a manual process, not a self-service button.

## Incident handling

1. Detect: `/api/health` monitoring plus application logs.
2. Contain: rotate affected secrets, disable accounts, delete sessions.
3. Eradicate and recover: restore from a tested backup if needed.
4. Notify affected businesses and authorities as required by applicable law
   and policy.
5. Record the outcome and add a regression test.

## Backups and restore testing

- `scripts/backup.sh` creates a gzipped `mongodump` archive and prunes old ones.
- `scripts/restore-test.sh` restores into a scratch database, prints collection
  counts, then drops it. It refuses to restore over the source database.
- Run the restore test regularly; an untested backup is not a backup.

## Deployment and monitoring

- `Dockerfile` and `docker-compose.yml` provide MongoDB (single-node replica
  set for transactions), Redis (reserved for future BullMQ workers) and the app.
- `/api/health` pings MongoDB for liveness/readiness.

## Testing

- `npm test` runs Vitest unit tests for money arithmetic, permissions, fiscal
  periods, module gating, localization and form parsing.
- `npm run verify` runs lint, TypeScript, tests and a production build.
- Not implemented: automated browser/E2E tests, load/performance tests, and
  penetration testing.

## Known limitations

- No MFA, password reset or email verification.
- No field-level encryption: rely on TLS in transit and MongoDB/Atlas
  encryption at rest.
- Document uploads have no live malware scanner; files are marked unscanned and
  pending/infected files are blocked.
- Email/SMS/push delivery adapters are not implemented; the outbox records and
  retries them.
- Offline drafts and synchronization are not implemented.
- Fonepay and IRD/CBMS integrations await official credentials and specs.
- Bikram Sambat appears in the workspace header; dark mode and full Nepali
  translation are still pending.
