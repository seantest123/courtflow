# Production backup and recovery runbook — 6.5

Status: backup and restore rehearsal OPEN. Reviewed 2026-12-16. No database backup created by this review.

## Verified baseline
- Supabase project uxmhsigqahdsgianqlof, organization bpoeysrzxexcrhnzqmar, Free plan, ACTIVE_HEALTHY, PostgreSQL 17.6, Singapore region.
- 50 applied migrations listed, latest booking_slot_read_privacy (20261215170847). Migration inventory is not a data backup or a complete restore baseline.
- Pricing editor currently locked at PHP300; retain Admin View, no pending holds or payments at last preflight. Production Vercel recovery deployment dpl_AEjQwUTaX73QNq5RgMZoSHeoWjf3 (b393150); staged pricing preview dpl_22PUMcUw8uMKyKVTrVgLmSCNapJS (9208038); exact manual checkout v15 recovery source in staged/6.1-configured-pricing/rollback-v15/index.ts, unchanged helper preserved. Do not roll back frontend or Edge to incompatible fixed-price versions after variable pricing is active.

## Backup acquisition
Free plan has no guaranteed accessible automatic daily backup. See https://supabase.com/docs/guides/platform/backups and https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore. Owner may choose manual logical export with CLI or paid managed backups; do not upgrade without authorization. MCP tools cannot list/download physical backups or run pg_dump. Do not export customer records, auth hashes or secrets to chat or GitHub.

Manual route: owner uses trusted encrypted local storage, installed Supabase CLI and Docker, verified CLI help, and Dashboard Connect direct/session pooler connection string with existing local DB password. Do not reset credentials casually or put them in chat, repository, or persistent command history. Supply connection locally using a temporary environment variable DB_URL. Official guide commands:

    supabase db dump --remote="$DB_URL" -f roles.sql --role-only
    supabase db dump --remote="$DB_URL" -f schema.sql
    supabase db dump --remote="$DB_URL" -f data.sql --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"

Preserve migration history separately and any custom managed-schema auth/storage policies/triggers according to current official guide. Record successful command exit codes, timestamp, file size and checksum locally. Database dumps may contain sensitive data; encrypt them, use restricted offsite storage and define retention. Never paste contents in chat. Do not treat CSV exports as a complete recovery solution.

Managed route: owner checks Database > Backups for timestamp and availability after choosing plan; no restore into production. A previous daily snapshot may omit recent data, so obtain a current export for release where necessary. Verify actual accessible backup rather than assuming plan entitlement guarantees a particular recovery point.

## Additional recovery components
Database backup does not contain Storage object bytes. Back up actual files from Storage > Files, including payment QR, receipts, avatars, feedback and event assets; preserve paths, metadata and access restrictions. Keep encrypted separate copy. Verify all active Edge Functions and dependencies/version snapshots; keep protected configuration and credential recovery procedures outside Git. Preserve Auth settings/templates, SMTP config, Vault/root key recovery if used, extensions, Realtime/publications, scheduled jobs and project settings. Restore jobs and integrations only after reviewing destination endpoints; disable outbound mail, payment, webhooks and production job credentials in isolated recovery environment before enabling any test. Source inventory alone is not proof of recoverability.

## Restore rehearsal and release gate
Restore to an isolated environment, never overwrite live DB. Review official restoration prerequisites and constraints, validate schema, RLS/auth, bookings/slots, balances/transactions, payments/holds, receipt paths and functions, compare counts and financial aggregates against backup-time manifest. Restore object bytes and confirm access restrictions. Verify no outbound real emails or payment calls. Record date, result, recovery point and actual restore duration, and remaining gaps. Current rehearsal not performed; no full data recovery certified. No paid resources or destructive operations authorized by this document.

Pricing deployment: after backup/recovery approval and preview acceptance, release compatible frontend and corrected Edge while rate locked, verify routes and endpoint, then execute approved staged activation only with quiet preflight. Retain compatible code and avoid changing actual rate during rollback unless authorized. If issue after activation, stop new bookings using maintenance with owner approval, preserve valid holds, recorded amounts and financial records, assess forward fix before older version rollback. No full restore unless incident plan and explicit approval.


### 2026-12-16 — manual database archive acquired and catalog verified
Operator completed local PostgreSQL 17.12 command-line tools installation on Windows. Following unsuccessful old-password authentication attempts and direct-host resolution failure, operator reset database password privately; session-pooler pg_dump custom-format export succeeded. Operator screenshot confirms `BACKUP ARCHIVE READABLE` after pg_restore --list, filename berrysmash-2026-12-16-0358.dump, 1,778,752 bytes, stored under local %LOCALAPPDATA%\\BerrySmashBackups per command. No password or backup contents shared. Catalog readability is not full archive-data verification or isolated restore. SHA256 value not visible in screenshot; retain locally. Raw pg_dump is a logical recovery artifact, not a complete managed Supabase project recovery: roles/configuration and actual Storage object bytes separate; restore to isolated target with integration isolation and verify before claiming recoverability. Keep protected encrypted secondary copy. Password reset may affect external direct connections; do not claim all Edge Functions inspected (previous tool call limit interrupted source inventory). Production HTTP and read-only database checks performed separately; no application/schema/mode or pricing changes. Current pricing release remains gated on remaining recovery and browser acceptance; next preserve actual Storage files and verify archive data extraction/isolated restoration. No full Phase 6 completion claimed.
