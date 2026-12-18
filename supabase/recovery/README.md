# Recovery runbook — 2026-12-12
Recovery branch: recovery/2026-12-12-pre-permissions. Do not modify it.
## Incident procedure
Stop changes; identify failing workflow, deployment and migration; preserve evidence. Do not restore an entire database to fix a single code defect. Obtain approval before rollback.
## Database
Targeted rollback scripts in this directory reverse only the named migration. They remove protections; use only when necessary. Check current schema and dependencies, export affected data securely, execute approved script in SQL editor, verify affected workflow, repair and reapply protection. Never run all scripts indiscriminately.
## Frontend
Identify last known working deployment in Vercel, verify backend compatibility before promoting or rolling back. No production changes without approval.
## Free plan data recovery
No managed backup assumed. Use trusted local Supabase CLI/pg_dump tooling with credentials kept locally; export schema and data privately, encrypt backups, verify restore in isolated environment. Auth, storage objects, secrets, cron and edge functions require separate inventory and recovery verification. Never commit customer records, credentials or secret values to GitHub.
## Current limits
Source checkpoint and four targeted rollback scripts exist. Full schema/data export, isolated restore rehearsal, deployed Edge Function archive and Vercel rollback target verification remain pending. Rollback scripts have been read back, not executed. No database permissions changed.
