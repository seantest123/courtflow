# Decision log
## 2026-12-11 — Approved project realignment
Adopt seven sequential phases in Master Roadmap v2.0; one active task; feature freeze; unrelated ideas deferred; evidence-based completion. Preserve existing implementation and production. Resume phase 1 task 1.1. Paddle notification backend resumes at 2.13, integrated testing phase 5, cleanup phase 6 subject to security exceptions.
## 2026-12-11 — Living documentation
GitHub development branch is authoritative project record; six permanent files, updated as part of task completion. ChatGPT project instructions bootstrap retrieval. Continue CourtFlow and Realign CourtFlow are short commands. No sensitive credentials or customer records in project docs.
Existing business rules in Master Control remain unchanged; future changes require explicit approval.

## 2026-12-11 — Payment scope correction
User confirmed semi-automated GCash QR/mobile-number payment with owner verification before booking confirmation. Automatic payment verification and confirmation deferred. Other nine proposed business objectives unchanged. Existing payment code preserved; implementation verification pending.

## Approved business objectives — Task 1.1
User approved all ten objectives on 2026-12-11: online reservations; semi-automated GCash with owner verification before confirmation; booking conflict prevention and availability management; walk-ins, schedules and pricing; customer accounts, restrictions and balances; payment and revenue records; essential email confirmations and reminders; maintenance and temporary closures; future expansion readiness without implementing deferred features; independent client operation after turnover.
Evidence: read-only database inspection found Court 1 as sole active court, GCash enabled, Maya and bank transfer disabled, manual payment receipt and review fields present. App.jsx inspection found manual payment and channel references. End-to-end verification deferred to applicable backend and QA tasks; no code or database changes.

## 2026-12-11 — Task 1.2 customer scope approved
Included: public availability; registration, login, email verification, password recovery; up to three hourly slots including nonconsecutive; GCash QR/mobile number, receipt submission, confirmation after admin approval; upcoming/history bookings; eligible rescheduling and balance conversion; view/use balance; profile management; confirmation/reminder emails; paddle launch subscriptions. Deferred: actual paddle rental checkout, automated payment verification, additional courts, card/Maya. Acceptance: each included capability must work end to end under approved policies and authorization in later technical and QA phases. User approved all listed scope.

## 2026-12-11 — Task 1.3 administrator scope approved
User approved dashboard, reservation management, walk-ins with availability blocking, GCash receipt approval/rejection and confirmation, GCash settings, court availability/hours, rates/fees, customer histories, restrictions/restoration, authorized balance adjustments with transaction records, financial records, four approved maintenance modes, secure Admin View, paddle Coming Soon/subscribers/controlled launch notifications, separate authorized admin authentication. Deferred: automated payments, actual rental checkout/inventory, multi-court operations, full accounting software. Acceptance: included workflows verified end to end with authorization and financial integrity in later phases.

## 2026-12-11 — Task 1.4 booking policies approved
User approved Court 1 only, hourly slots, maximum three including nonconsecutive, public browsing, authentication before booking, admin verification of GCash before confirmation, no double booking, non-refundable payments, eligible rescheduling or balance conversion at least 12 hours before session (inclusive cutoff), locked below 12 hours, walk-ins block availability, customer restrictions and court closures enforced. Acceptance: server-side enforcement and boundary/conflict tests in later phases. Payment deadlines and balance handling remain task 1.5.

## 2026-12-11 — Task 1.5 payment and balance policies approved
User approved GCash QR/mobile number, authorized manual verification, receipt submission, configurable submission deadline (existing UI 5–60 minutes), reserved slots while awaiting verification, release expired unpaid holds, no confirmation on rejection, duplicate confirmation/credit prevention, non-refundable payments, eligible cancellation credit, balance use for eligible bookings, authorized audited adjustments and applicable account restrictions. Automated PayMongo deferred. User explicitly designated existing feedback form for payment problems, including transferred funds after deadline or failed submission: instruct customer not to pay again, report issue and await owner reconciliation. Reports do not themselves confirm bookings or credit balances. Verify existing form and payment guidance during 3.3/3.14 and payment integrity in 2.7/2.8 and phase 5; no new feature expansion. Source inspection confirmed deadline UI and existing no-repeat-payment guidance; runtime not verified.

## 2026-12-11 — Task 1.6 turnover deliverables approved
User approved functional customer/admin sites, Strawberry Sage, responsive layouts, semi-automated GCash, booking/facility management, email, feedback, production deployment, domain/SSL, security/backup arrangements, client ownership/access, operating manual, technical documentation, training/demo, final testing/acceptance and contractual support boundaries. Turnover requires approved features operational, no critical security/financial/booking issues, test resource cleanup, independent owner operation, explicit production approval and clear deferred scope. User reconfirmed manual GCash transfer and owner verification/approval followed by automated booking/record/email workflow; direct GCash API inquiry was exploratory, no scope change. No extension of contract obligations.

## 2026-12-11 — Phase 1 gate passed
Previously approved feature freeze reconfirmed by user continuation; backlog BL-001–004 verified against approved scope. Tasks 1.1–1.7 completed; fixed agreed delivery scope established. Advance to 2.1 database structure and data integrity. No new features authorized.


## 2026-12-12 — Task 2.1 / Issue 1
Approved public availability and pricing; private booking slots own-only for customers, full admin access. Rollback-only SQL tests passed anonymous zero rows, unchanged availability count on sampled court/date, customer own-only and admin full access. Initial anon test exposed is_admin execute permission error; corrected admin SELECT policy role to authenticated. Staged migration commit 1bdb4aeaac3f5d530225f2a9fdc71263acaf4403 at supabase/pending/booking_slot_read_privacy.sql. Shared backend unchanged. Next: explicit shared-backend application approval and original frontend compatibility check, apply migration, verify affected workflows. Other integrity findings remain pending; no phase advancement.


### 2026-12-12 — Booking privacy deployment dependency
Main App.jsx lines 712 and 2224 query booking_slots directly for availability; development uses berry_calendar_availability. User approved deferring activation until compatible production frontend is deployed. Migration 1bdb4aeaac3f5d530225f2a9fdc71263acaf4403 remains unapplied. Mandatory phase 6 deployment gate: verify compatible frontend, apply policy, verify public availability, customer own-only and admin access, rescheduling and walk-ins; record results before turnover. Task 2.1 continues with Issue 2 financial integrity constraints; Issue 1 remains open pending deployment. No production changes.


### 2026-12-12 — Task 2.1 Issue 2 financial constraints
User approved shared database activation. Migration financial_value_constraints from commit b1b7ba8d99fd5dd5cb35dd8ade08ed2ea75a7276 applied successfully; all six CHECK constraints verified validated. Rollback-only tests rejected invalid values and accepted unchanged valid values. Existing manual amount/fee checks retained; signed ledger amounts preserved. No frontend deployment or pricing change. Full workflow testing remains for 2.7/2.8 and phase 5. User clarified original PHP300 was their chosen standard hourly rate; investigate configurable replacement in 2.6. Issue 2 constraint remediation complete; next Issue 3 overlapping booking protection. Issue 1 remains deferred to phase 6 compatibility gate.


### 2026-12-12 — Task 2.1 Issue 3 remediation
User approved activation with full concurrency verification deferred to mandatory tasks 2.5 and 5.4. Preflight found zero invalid slots, invalid holds or active conflicts. Migration hourly_booking_and_reciprocal_hold_guard applied successfully from commits 32274e6fa04b08813140db2479bc3a49daaccb42 and 4f0f49ac6877b9a6527f64fa877b124b0c256fa1. Both hourly constraints validated; both reciprocal triggers enabled. No frontend deployment. Prior rollback tests passed; full concurrent and end-to-end balance/reschedule verification remain outstanding. Issue 3 remediation applied; next Issue 4 status constraints audit. Issue 1 production compatibility gate unchanged.


### 2026-12-12 — Task 2.1 Issue 4 status integrity
User approved activation. Inspected existing records, database functions, development frontend and relevant deployed legacy payment functions. Rollback tests validated existing records and rejected invalid values in bookings, booking_slots and balance_transactions. Migration booking_status_constraints from commit 76e3697b1d23a4849d5b25ca357737bb804fc4f7 applied successfully; all three constraints validated. Existing manual payment and hold constraints retained. No frontend deployment or payment activation. Status transition and end-to-end workflow verification remain in later roadmap tasks. Issue 4 remediation complete; next Issue 5 anonymous database permissions.


### 2026-12-12 — Recovery prerequisite
User approved bringing essential Task 6.5 recovery work forward before Task 2.1 Issue 5 permission changes. Created recovery/2026-12-12-pre-permissions from feature/admin-studio. Supabase project healthy; backup availability and restore capability not verified by connector. Next: inspect dashboard database backups and establish secure recovery plan, including schema/data, auth, storage, edge functions and configuration. No database permissions changed. Resume Issue 5 after recovery readiness verified.


### Resume development — 2026-12-12
User explicitly requested resuming development due to approaching turnover and no terminal access. Defer remaining full data backup/restore rehearsal, Edge Function archive and Vercel rollback verification to 6.5. Existing recovery artifacts retained. No destructive operations; require targeted reversal and compatibility verification for changes. Resume 2.1 Issue 5, preserving legacy frontend dependencies. Full data recovery remains unverified.


### 2026-12-12 — Task 2.1 Issue 5
User approved narrow shared database migration restrict_table_administrative_privileges; applied successfully. Rollback-only pretest showed zero ordinary CRUD privilege changes for anon/authenticated/service_role across 28 public tables. Postcheck zero effective TRUNCATE/TRIGGER/REFERENCES table privileges for anon/authenticated; anonymous courts, closures, booking_slots and settings reads succeeded. SQL and reversal committed under supabase/pending and supabase/recovery. Preserve legacy booking reads; broader anonymous CRUD review remains pending, full workflow QA pending. Next: finish 2.1 foreign key and migration baseline audit, then 2.2. No frontend deployment or data deletion.


### 2026-12-12 — Task 2.2 SMTP deferral
Dashboard screenshots confirm custom Auth SMTP disabled, mandatory email confirmation and anonymous sign-ins disabled, secure email change enabled, minimum password length 6, secure password change disabled, production reset redirect configured. Signup toggle and fourth redirect not verified. Owner approved deferring Auth SMTP and recovery testing because client Gmail access unavailable. Mandatory completion gate before turnover (2.2 outstanding, 5.8/6.4 verification); preserve existing Edge Function SMTP. No settings changed. Next align frontend password validation and assess secure password change compatibility before shared Auth settings changes.


### 2026-12-12 — approved transition to Task 2.3
Owner approved deferral of remaining 2.2 browser authentication tests to Phase 5 (5.8), SMTP/recovery and backend password settings to mandatory pre-turnover gates (6.4/6.9). Task 2.2 implementation reviewed, not fully complete. Active task 2.3 administrator authentication and authorization; verify internal RPC authorization, admin session and payment approval protections. No configuration changes.


### 2026-12-12 — approved transition to 2.4
Owner approved moving remaining 2.3 browser login/logout/revocation, live endpoint and signed URL tests to mandatory Phase 5 QA (5.2/5.8). Task 2.3 backend audit passed tested scope, not fully complete. Active task 2.4 court availability and booking engine. Preserve approved booking and manual GCash rules.


### 2026-12-12 — booking overload correction activated
Owner explicitly approved shared Supabase migration booking_overload_defaults. Preflight matched five original definitions and ACLs to staged recovery and migration scripts; apply returned success. Postcheck all ten signatures have zero defaults, anon/authenticated execute denied; service_role retained for recreated signatures, shorter submit_request remains denied. Both validator signatures returned 900 for three nonconsecutive hours (explicit false on longer). Rollback-only negative tests rejected duplicate, outside-hours, invalid hour, four slots and past dates. No frontend deployment or booking data changes. Task 2.4 remains active; next verify closures, advance limit, active holds and actual booking RPC workflows, including Admin View true; recovery script retained.


### Task 2.5 exit / 2.6 entry
Owner approved retaining simultaneous booking test as mandatory 5.4 QA; existing unique indexes and reciprocal triggers verified active, zero current booked/hold conflicts. Concurrency not certified. Active task 2.6 pricing and operating hours; owner-approved customizable hourly rate, initial 300, historical amounts preserved. Audit before changes.


### Task 2.6 — approved shared database activation
Owner explicitly approved four staged database updates with rate locked. Applied migration locked_configurable_pricing_and_operating_hours successfully to uxmhsigqahdsgianqlof. Postcheck rate 300, rate_editing_enabled false, hours 10–17, three validated guards and two quoted RPCs installed. No frontend promotion or automated payment activation. Next verify legacy compatibility and deploy compatible balance endpoint after recovery preparation; frontend build/browser verification remains blocked by Vercel quota. Keep variable rate locked until production compatibility and explicit rollout approval. Task 2.6 remains open.


### Task 2.6 — balance endpoint activation
Legacy and current validators returned 900 for three nonconsecutive slots after migration. Owner approved shared pay-with-balance replacement. Preflight deployed v21 entrypoint matched recovery source and helper matched staged helper. Deployed v22 ACTIVE, source and helper readback exact, verify_jwt false unchanged (function authenticates bearer token). No frontend promotion or rate unlock. Runtime HTTP/authenticated booking QA outstanding; Vercel quota remains blocker. Next verify endpoint runtime and development build, then assess 2.6 exit with rate unlock deferred to approved production rollout.


### Approved transition 2.6 → 2.7
Owner approved advancing to 2.7 semi-automated GCash verification. Task 2.6 backend implementation verified within tested scope; final acceptance remains open. Mandatory Phase 5 QA: authenticated balance endpoint, stale quotes, walk-in and customer calendar browser tests, build verification. Rate stays locked at 300 until approved compatible production rollout. Active task 2.7: audit manual payment state transitions, proof ownership, amount matching, expiry and duplicate confirmation before changes.


### 2026-12-12 — Approved transition 2.8 → 2.9
Owner approved deferring independent simultaneous financial transaction testing to mandatory Phase 5.4 (also financial QA 5.5). Task 2.8 backend milestone exit accepted: sequential financial safeguards, administrator audit/ledger and customer/admin balance UI checks passed as recorded; full acceptance remains awaiting concurrency verification. Test isolated simultaneous spending and duplicate conversion, reconcile ledger and booking outcomes before turnover. Active task 2.9 rescheduling and cancellation rules; inspect existing server enforcement of ownership, 12-hour cutoff, atomic slot movement, availability and historical amounts before changes. No production changes.


### Approved transition 2.9 → 2.10
Owner authorized milestone advancement. 2.9 backend verified within recorded scope, cancellation source restored and prior cancellation/conversion tests credited. Full acceptance remains open: exact upcoming cutoff, held-slot rejection (tool blocked), authenticated HTTP/browser integration mandatory 5.1/5.4/5.5; Admin View maintenance mismatch investigate in 2.11. Active task 2.10 customer restrictions and account management; credit prior 2.8 tests and inspect remaining enforcement paths. No production changes.


### Task 2.10 backend exit / 2.11 entry
Owner authorized independent verification and advancement. Rollback-only actual quoted checkout RPC tests passed: banned GCash and balance denied, suspended GCash denied, frozen balance denied, expired suspension with frozen balance ordinary booking eligibility allowed. Prior 2.8 restriction/admin audit tests and 2.10 ACL/source audit credited. Full positive GCash checkout with freeze, restricted reschedule/conversion runtime and authenticated browser tests remain mandatory Phase 5. Backend milestone exit within tested scope; active 2.11 maintenance modes and Admin View authorization, investigate reschedule trigger mismatch. No persistent database changes or production promotion.


### Owner-directed 2.10 completion gate
Owner clarified that 2.10 must be completed before advancing. Restore 2.10 as active; 2.11 awaits verification. Preserve all verified evidence. Outstanding positive GCash checkout with frozen balance, restricted reschedule/conversion runtime and authenticated workflow verification must be resolved before advancement unless owner explicitly approves a revised gate.


### 2.10 acceptance closure / 2.11 entry
Owner confirmed corrected browser behavior after requested freeze/unfreeze retest (interpreted as passing both and GCash availability). Prior owner first four checks passed; rollback database acceptance tests passed. Fix ddd1c41 deployed to preview dpl_A4vpRCMcnQ71tQuGTGyjREVmdMB1, READY verified. Automatic deployment trigger cause unresolved; manual preview successful. 2.10 complete within acceptance scope; general Phase 5 regression remains. Active 2.11 maintenance modes and Admin View authorization. No production promotion. Test account cleanup after final retest not explicitly confirmed.

- Approved: defer 2.11 remaining acceptance to mandatory Phase 5.7/5.8; not waived. No activation until runtime tests pass. Advance 2.12.

- 2.11: owner requested completion following earlier explicit activation approval. Activated tested narrow RPC/edge correction; full browser/HTTP and concurrency acceptance remains open, no production frontend promotion.
- 2.12 engineering decision: use transaction-derived email event outbox and secret-authenticated worker instead of trusting browser-supplied recipients/content; claim before SMTP, track accepted/uncertain/skipped without automatic resend of ambiguous outcomes. Keep manual GCash worker unchanged. Legacy public senders must be retired in coordinated rollout, preserve old finalize payment logic by replacing email dispatch only. Scheduler one-minute cadence proposed for prompt status events; no rollout yet. No new business scope; decision staged pending explicit shared backend approval and controlled delivery verification.

### 2026-12-12 — 2.12 secure email activation
Owner explicitly approved shared Supabase email cutover and verification. Preflight: no upcoming reminders, no pending/sending manual confirmations, one existing worker secret, two legacy pending payments dated July 2–3 with none in preceding hour; left all financial records unchanged. Applied migrations secure_booking_email_outbox and secure_booking_email_scheduler successfully. Deployed berry-send-booking-events v1 and notification-only finalize-booking v23; exact source matches staged proposals. Retired send-status-email v18, send-confirmation v25, send-reminders v19 using inert HTTP 410 stubs; source readback matched and actual unauthenticated requests returned 410 (request IDs 30607–30609). Worker without secret rejected 401 (30605); authorized empty-queue worker HTTP 200 (30612), accepted/uncertain/skipped/recordFailures all zero. New cron every minute active; old reminder cron inactive; first cron run succeeded and corresponding HTTP 200 (30611). Existing manual GCash confirmation v9 and its cron unchanged and active; reconciliation remains active and paddle launch inactive. Live ACL: authenticated queue read false, anon claim false, service update true. Post-activation rollback test passed actual authenticated rescheduling, booking price/reminder reset, event generation, duplicate no-op/claim suppression and customer queue-read denial. No test mail sent or fixture persisted; zero outbox rows afterward. Canonical GitHub sources synchronized: status 0856e10, confirmation f4ad70e, reminder d8f04e3, finalizer 7c1bd3c. Older frontend still calls retired status endpoint (harmless 410; notifications now generated from database); remove obsolete requests during functional cleanup. No production frontend promotion. Two identified email defects remediated at implementation and tested scope; independent concurrency, controlled actual SMTP/inbox delivery, failure recovery monitoring and browser integration remain mandatory. 2.12 awaiting verification, not fully complete; next controlled approved test-account delivery. 2.11 browser acceptance still outstanding. No 2.13 advancement yet.

### Deployment batching — owner approved
Defer nonessential Vercel preview deployments; consolidate related development commits and use preview builds at meaningful browser acceptance milestones. Vercel rejected preview of 390f3e6 with HTTP 402 api-deployments-free-per-day and retryAfter 86400. Do not repeatedly retry or upgrade automatically. Frontend obsolete email calls removed in 390f3e6; build/browser verification pending. Continue safe backend/source work; preserve mandatory 2.11 browser and 2.12 controlled SMTP delivery/concurrency gates. No production promotion or additional paid resources authorized.

### Approved 2.12 QA deferral / 2.14 active
Owner approved moving actual SMTP delivery and independent email concurrency verification to mandatory Phase 5.6 and 5.4/5.8, not waiving them. Existing 2.13 subscription backend rollback tests credited; browser and launch delivery remain deferred QA, actual rentals and launch inactive. Active 2.14 backend security and error handling, last Phase 2 task. Initial audit: all 29 public ordinary tables have RLS enabled; security advisor reports 8 intentional no-policy tables, pg_net extension placement warning, 1 intentional anonymous calendar definer, 16 authenticated definer warnings requiring function-by-function review, leaked-password protection disabled (Auth preturnover gate). Anonymous private table query failed permission denied is_admin, not a data disclosure; excess anonymous table-level grants remain defense-in-depth issue. Profile protected fields trigger inspected and retains restrictions. Calendar RPC returns only start_time/is_mine. Staged 2.14-anon-least-privilege.sql removes unnecessary anonymous private table reads/writes and public-table writes; rollback test passed, retaining public courts, closures, legacy booking slots, paddle catalog/settings and calendar RPC. Not applied. Next: review exact ACL recovery, compatibility and sensitive RPC authorization/legacy Edge endpoints before shared migration approval. No production change. Booking-slot privacy gate remains at compatible production release. Do not claim Phase 2 completed.
