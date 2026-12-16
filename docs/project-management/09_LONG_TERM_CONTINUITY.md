# CourtFlow / The Berry Smash — Long-term continuity and restart guide

Last reviewed: 2026-12-16. This is a navigation and recovery guide, not a substitute for current live verification or the authoritative roadmap. Update this guide when environments, ownership, or recovery procedures change. Never assume the dated snapshot remains current.

## 1. Start here after any interruption (including 6–12 months)

Repository: seantest123/courtflow. Development branch as of this date: feature/admin-studio. Open docs/project-management/ in that branch. Confirm branch, repository access, latest commit and production deployment before touching code. If the repository is transferred, use the owner's current repository and verify its identity; do not recreate the app from old chat transcripts.

Read in order:
- 01_MASTER_CONTROL_PROMPT.md — controlling rules, approved business policies and owner-controlled design.
- 02_MASTER_ROADMAP.md — approved sequence and phase gates.
- 03_CURRENT_CHECKPOINT.md — latest dated entries for active task, evidence and exact next action (earliest entries are historical).
- 04_FUTURE_BACKLOG.md — deferred features and scope restrictions.
- 05_CHANGE_LOG.md — historical implementation and verification evidence.
- 06_DECISION_LOG.md — approvals and policy changes.
- 07_DEFERRED_RELEASE_CHECKLIST.md — outstanding release and testing gates.
- 08_BACKUP_RECOVERY_RUNBOOK.md — recovery inventory and procedure.
- 09_LONG_TERM_CONTINUITY.md — this guide.
Use the latest dated evidence to resolve older status summaries; if conflicting, investigate rather than assume completion. Read any later added handover or operating documents. If the docs are inaccessible, report the missing access; do not fabricate status or ask the owner to reconstruct everything from memory.

## 2. Copyable restart prompt

> Continue CourtFlow. Act as senior engineer and project manager for The Berry Smash. Retrieve the current GitHub project-management documents (01–09 and any newer handover documents) from seantest123/courtflow, feature/admin-studio, or its verified successor. Read the latest checkpoint and decisions, audit current GitHub, Vercel and Supabase access and deployment state read-only, identify the active task and remaining release risks, and resume the approved roadmap. Do not rely on old chat memory, assume historical backups are current, implement deferred features, redesign approved screens, expose secrets, reset credentials, change production, restore data or merge without applicable approval. Preserve manual GCash verification, booking and balance integrity and existing data. Execute authorized non-production work, verify results, commit and update the records. If I need to do something manually, provide one exact actionable step at a time. If this is an incident rather than routine continuation, use the recovery runbook and protect live data first.

## 3. System map (dated identifiers, recheck before use)

- React + Vite: src/App.jsx, src/index.css, src/pricing.mjs; repository is source of truth. Use package.json and lockfile to establish actual install/build/test commands. Do not blindly upgrade dependencies.
- Vercel project prj_EWrIo2JFBUuZnIiP7yb2UrhgF758; original site https://courtflowtest.vercel.app/ and /admin. Verify current official domain, deployment SHA, environment and ownership in Vercel before action. Preview frontend may share the live Supabase backend; preview is NOT automatically a safe database sandbox.
- Supabase project uxmhsigqahdsgianqlof; PostgreSQL 17.6 last observed, Singapore region. Auth, RLS, Storage, Edge Functions, pg_cron/pg_net and Vault dependencies. Recheck applied migrations and deployed Edge versions before changes; never rerun the original schema on an existing DB.
- GCash QR/mobile transfer with owner/admin verification; payment approval confirms bookings via existing backend. Automated PayMongo/QR Ph, card/Maya, paddle checkout/inventory, multi-court expansion and dedicated email campaigns deferred. Gmail SMTP handles approved essential emails.
- Account ownership, billing, recovery contacts, MFA, API keys, SMTP and database connection secrets must be kept in owner-approved secure custody outside this repository. Use provider invitation/transfer mechanisms and least privilege. Do not put passwords, private receipts, dumps or tokens in chat/GitHub. Check actual transfer status under Phase 7, not assumed complete.

## 4. Dated checkpoint — 2026-12-16

Active 6.1 configurable pricing release. Preview application SHA ddfa214a7cca235c0610d5f6ebc92b2a50bf1bfe, deployment dpl_5WNRKo5M7ubMRaHPi8rQTctcLid6, https://courtflow-dsyo12rkw-iseany.vercel.app/. Owner confirmed draft slot editing works and GCash one-hour fee example shows PHP300 rental, zero fee, PHP300 total. Arithmetic and rollback-only pricing integration evidence in logs; no claim of full end-to-end real payment QA. Last live preflight: 1 court, maintenance_booking, PHP300, rate editing locked, 0 active holds and pending payments, both lock constraints validated. Last recorded production deployment dpl_AEjQwUTaX73QNq5RgMZoSHeoWjf3; live manual checkout v15. Recheck all of this before release.
- Staged pricing release: staged/6.1-configured-pricing/index.ts, rollback-v15/index.ts, activate-rate-editor.sql; combined activation and separate storage-range migration are mutually exclusive. Repeatable tests/pricing/pricing.test.mjs and checkout-selection.test.mjs.
- Owner accepted postponing full isolated restore rehearsal for timeline; no Docker installation needed now. Task 6.5 remains open; not a recovery certification or blanket waiver of final turnover gates. Existing backup and targeted rollback safeguards support preparing the controlled pricing release; explicit production release and activation approval still required.
- Next: fresh preflight and verify current artifacts/recovery access; seek explicit coordinated release authorization. Deploy compatible frontend and Edge while rate locked, verify compatibility, then authorized activation with quiet preflight. Keep PHP300 unless owner separately approves rate change. Never roll back to incompatible fixed-price code after variable quotes/bookings exist.
- Historical PHP612 nominal PayMongo attempts identified by operator as simulations; provider status/test flag discrepancy unverified, deferred with PayMongo; broader release/acceptance and client turnover gates remain in roadmap and deferred checklist. No claim of full readiness.

## 5. Backup location and future restoration workflow

As of 2026-12-16, operator's Windows computer: %LOCALAPPDATA%\\BerrySmashBackups (open via Win+R). Archive berrysmash-2026-12-16-0358.dump, 1,778,752 bytes. Operator verified archive listing and full extraction to NUL via PostgreSQL 17.12 pg_restore, not a database restore. Nine Storage files reported, zero empty: avatars 2, berry-event-posters 1, berry-feedback-images 1, berry-payment-qr 2, berry-payment-receipts 3. Individual hashes and original paths not independently verified. Never assume this old snapshot captures newer bookings; obtain current backup/manifest before risky changes when possible.

A. Preserve archive and storage paths securely, encrypted secondary copy, locally retained SHA256 and timestamps. Confirm the owner's access; no customer data or secrets in GitHub. Maintain current backup cadence and verify provider retention/plan.
B. On returning later, check PostgreSQL/Supabase versions, current official migration/restore documentation, available secure recovery copies and current environment. Record incident scope and recovery point; do not overwrite live data.
C. For a rehearsal, use a disposable isolated Supabase-compatible environment, preferably local Docker/CLI if supported. Docker was not available on the operator machine at last check. Install only when resuming rehearsal, following current official requirements. Do not use production credentials, production URLs or live job/email/payment integrations. Keep outbound integrations and schedulers disabled before any restored logic can run; inspect archive schemas, jobs, Vault, managed roles, extensions and dependencies. Never restore all managed schemas blindly over an initialized environment. Follow 08_BACKUP_RECOVERY_RUNBOOK.md and current provider-specific restore procedures; use a secure local terminal, not chat uploads.
D. Verify restoration errors, schema/roles/RLS, Auth behavior, actual Storage object bytes and policies, booking/slot integrity, balances, payment records, RPCs and historical aggregates against backup-time evidence. Document timestamp, recovery point, elapsed restore time and any gaps. Only claim successful recovery after tests pass. Verify provider configuration and Edge source/secrets recovery separately.
E. For actual loss or corruption, contain the incident with authorized maintenance; preserve evidence and a current snapshot where possible; assess newer bookings/payments and reconcile before approving restoration. Rehearse in isolation first. Restore/cut over production only with explicit approval and an incident-specific recovery/rollback plan. Never replay real payment or email operations blindly.

## 6. Routine maintenance and handoff

When reopening: confirm access and current billing/ownership, read current logs/status, review backups, check official domain/TLS, Edge deployments and scheduler/email health, and verify approved booking/payment workflows using safe tests. Do not send real payments or bulk email without approval. Fix critical risks first; defer unrelated enhancements. After each significant task record date, files/commits, migrations, deployment SHA/URL, evidence, rollback, blockers and exact next action in the relevant permanent docs; update the current checkpoint and backlog/decision/release records as applicable. At final turnover, update this guide with verified owner custody, current URLs and deployment, backup location/cadence, operating manual, support boundaries and unresolved risks. Keep a secure offline copy of nonsecret documentation and repo access instructions so continuity does not depend on a ChatGPT subscription or a single account.


### 2026-12-16 — Historical PayMongo intents clarified by operator
Operator explicitly identifies both July 2 and July 3 2026 PHP306 pending QR Ph intents (PHP612 nominal total) as PayMongo payment simulations only. Earlier audit recorded them as non-test pending and unlinked to bookings; the operator's clarification establishes reported test purpose, not independently verified provider settlement or test/live environment metadata. No known actual missing PHP612 or confirmed customer payment established. Reclassify follow-up as legacy simulation record verification/cleanup deferred with PayMongo (BL-004), not a confirmed financial loss or standalone blocker to controlled 6.1 pricing release. Preserve records unchanged; if PayMongo work resumes or evidence of real funds emerges, verify merchant environment/status and reconcile discrepancy before authorized cleanup. No deletion, status edit, refund, credit or payment action authorized. Current manual GCash workflow unchanged. Explicit production pricing rollout/activation approval still pending; full restoration rehearsal deferred and recorded separately.
