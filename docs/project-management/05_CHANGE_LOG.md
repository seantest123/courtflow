# Change log
## 2026-12-11 — Governance baseline
Establish six living project management documents on feature/admin-studio. No application or database changes authorized in this setup. Previous implementation history remains in Git; historical verification claims require review against evidence. CP-001 records the interrupted Paddle Rentals work. Record future task IDs, files, migrations, commits, deployment and verification results here. Documentation-only commits may trigger preview builds.

## 2026-12-11 — Payment scope correction (1.1)
Updated governance documents to reflect user-confirmed semi-automated GCash workflow; automatic payment deferred. No application/database changes; runtime verification pending.

## 2026-12-11 — Task 1.1 completed
User approved ten business objectives; read-only database and source evidence reviewed. Roadmap and checkpoint advanced to 1.2. Documentation-only changes; no application/database changes or production deployment. Runtime testing remains pending.

## 2026-12-11 — Task 1.2 completed
Customer scope approved; acceptance criteria recorded in decision log. Roadmap/checkpoint advanced to 1.3. Documentation only; no application/database changes or production deployment.

## 2026-12-11 — Task 1.3 completed
Administrator scope approved; acceptance criteria recorded. Roadmap/checkpoint advanced to 1.4. Documentation only; no application/database changes or production deployment.

## 2026-12-11 — Task 1.4 completed
Booking/cancellation policies approved; acceptance criteria recorded. Roadmap/checkpoint advanced to 1.5. Documentation only; no application/database changes or production deployment.

## 2026-12-11 — Task 1.5 completed
Payment/balance policies and existing feedback form as payment issue reporting channel approved. Source deadline and no-repeat-payment guidance inspected. Roadmap/checkpoint advanced to 1.6. Documentation only; no application/database changes or production deployment.

## 2026-12-11 — Task 1.6 completed
Turnover deliverables and semi-automated GCash interpretation approved. Roadmap/checkpoint advanced to 1.7. Documentation only; no application/database changes or production deployment.

## 2026-12-11 — Phase 1 completed
Backlog verified; feature freeze remains active. Roadmap/checkpoint advanced to 2.1. Documentation only; no application/database changes or production deployment.


## 2026-12-12 — Task 2.1 / Issue 1
Approved public availability and pricing; private booking slots own-only for customers, full admin access. Rollback-only SQL tests passed anonymous zero rows, unchanged availability count on sampled court/date, customer own-only and admin full access. Initial anon test exposed is_admin execute permission error; corrected admin SELECT policy role to authenticated. Staged migration commit 1bdb4aeaac3f5d530225f2a9fdc71263acaf4403 at supabase/pending/booking_slot_read_privacy.sql. Shared backend unchanged. Next: explicit shared-backend application approval and original frontend compatibility check, apply migration, verify affected workflows. Other integrity findings remain pending; no phase advancement.


### 2026-12-12 — Booking privacy deployment dependency
Main App.jsx lines 712 and 2224 query booking_slots directly for availability; development uses berry_calendar_availability. User approved deferring activation until compatible production frontend is deployed. Migration 1bdb4aeaac3f5d530225f2a9fdc71263acaf4403 remains unapplied. Mandatory phase 6 deployment gate: verify compatible frontend, apply policy, verify public availability, customer own-only and admin access, rescheduling and walk-ins; record results before turnover. Task 2.1 continues with Issue 2 financial integrity constraints; Issue 1 remains open pending deployment. No production changes.


### 2026-12-12 — Pricing dependency (2.6 / 3.9)
Verified both berry_validate_booking overloads calculate base as 300 times selected hours; both berry_pay_balance overloads persist 300 per slot. No dedicated hourly rate column found in public catalog. Historical rationale and other payment paths unverified. Owner confirms admin-configurable hourly pricing is core scope. Acceptance: authorized admin rate changes, server-authoritative consistent GCash/balance/walk-in pricing, historical confirmed amounts preserved, accurate revenue records, unauthorized edits blocked. Audit existing controls and all consumers in 2.6; admin UX in 3.9. No pricing changes now; active task remains 2.1 Issue 2 financial constraints.


### 2026-12-12 — Task 2.1 Issue 2 financial constraints
User approved shared database activation. Migration financial_value_constraints from commit b1b7ba8d99fd5dd5cb35dd8ade08ed2ea75a7276 applied successfully; all six CHECK constraints verified validated. Rollback-only tests rejected invalid values and accepted unchanged valid values. Existing manual amount/fee checks retained; signed ledger amounts preserved. No frontend deployment or pricing change. Full workflow testing remains for 2.7/2.8 and phase 5. User clarified original PHP300 was their chosen standard hourly rate; investigate configurable replacement in 2.6. Issue 2 constraint remediation complete; next Issue 3 overlapping booking protection. Issue 1 remains deferred to phase 6 compatibility gate.


### 2026-12-12 — Task 2.1 Issue 3
Rollback tests reproduced partial booked-slot overlap and privileged hold insertion over confirmed booking. Hourly constraints staged in 32274e6fa04b08813140db2479bc3a49daaccb42; reciprocal hold guard staged in 4f0f49ac6877b9a6527f64fa877b124b0c256fa1. Both readbacks verified. Rollback tests passed adjacent slots, invalid duration and offset rejection, conflicting hold insert/update rejection, pending and confirmed transitions. User approved both corrections. Parallel advisory-lock probe inconclusive: second request acquired lock, simultaneous sessions not established. Neither migration activated. Next: establish independent concurrent sessions in safe environment, verify cross-table conflicts and balance/reschedule integration, then apply and verify approved migrations. No permanent test data or production deployment.


### 2026-12-12 — Task 2.1 Issue 3 remediation
User approved activation with full concurrency verification deferred to mandatory tasks 2.5 and 5.4. Preflight found zero invalid slots, invalid holds or active conflicts. Migration hourly_booking_and_reciprocal_hold_guard applied successfully from commits 32274e6fa04b08813140db2479bc3a49daaccb42 and 4f0f49ac6877b9a6527f64fa877b124b0c256fa1. Both hourly constraints validated; both reciprocal triggers enabled. No frontend deployment. Prior rollback tests passed; full concurrent and end-to-end balance/reschedule verification remain outstanding. Issue 3 remediation applied; next Issue 4 status constraints audit. Issue 1 production compatibility gate unchanged.


### 2026-12-12 — Task 2.1 Issue 4 status integrity
User approved activation. Inspected existing records, database functions, development frontend and relevant deployed legacy payment functions. Rollback tests validated existing records and rejected invalid values in bookings, booking_slots and balance_transactions. Migration booking_status_constraints from commit 76e3697b1d23a4849d5b25ca357737bb804fc4f7 applied successfully; all three constraints validated. Existing manual payment and hold constraints retained. No frontend deployment or payment activation. Status transition and end-to-end workflow verification remain in later roadmap tasks. Issue 4 remediation complete; next Issue 5 anonymous database permissions.


### 2026-12-12 — Recovery prerequisite
User approved bringing essential Task 6.5 recovery work forward before Task 2.1 Issue 5 permission changes. Created recovery/2026-12-12-pre-permissions from feature/admin-studio. Supabase project healthy; backup availability and restore capability not verified by connector. Next: inspect dashboard database backups and establish secure recovery plan, including schema/data, auth, storage, edge functions and configuration. No database permissions changed. Resume Issue 5 after recovery readiness verified.


### Recovery setup — 2026-12-12
Created and read-back verified four targeted rollback scripts and recovery runbook under supabase/recovery. No rollback executed. Free plan per user; secure manual schema/data export and isolated restore verification pending, along with Edge Function archive and Vercel rollback target. Issue 5 remains paused.


### Recovery metadata snapshot — 2026-12-12
Read-only export committed and read-back verified under supabase/recovery/schema-2026-12-12: 137 constraints, 231 columns, 48 policies, 49 indexes, 5 triggers, 28 relation ACL/RLS records, 5 column ACLs, 27 default ACLs, 51 public function ACLs. Partial metadata inventory, not restorable backup. Next: securely archive function definitions after secret review, Edge Functions, verify Vercel rollback and private data export/restore. No database changes. Issue 5 remains paused.


### Recovery function archive and deployment check
All 51 public and 2 berry_private application function definitions archived and read-back verified. Worker verifier references Vault by name, no embedded secret value observed. Screening is not comprehensive. Vercel returned three READY production-target deployments from feature/admin-studio, all isRollbackCandidate=false; actual alias and safe recovery target not verified. No promotion or rollback. Prioritize secure manual data export and isolated restore over exhaustive inventory; Edge Function archive pending. Issue 5 paused.


### 2026-12-12 — Task 2.1 Issue 5
User approved narrow shared database migration restrict_table_administrative_privileges; applied successfully. Rollback-only pretest showed zero ordinary CRUD privilege changes for anon/authenticated/service_role across 28 public tables. Postcheck zero effective TRUNCATE/TRIGGER/REFERENCES table privileges for anon/authenticated; anonymous courts, closures, booking_slots and settings reads succeeded. SQL and reversal committed under supabase/pending and supabase/recovery. Preserve legacy booking reads; broader anonymous CRUD review remains pending, full workflow QA pending. Next: finish 2.1 foreign key and migration baseline audit, then 2.2. No frontend deployment or data deletion.


### 2026-12-12 — Task 2.1 audit exit
Verified 33 validated foreign keys, 38 recorded migrations (including four recent corrections), zero orphan profiles, bookings without slots, invalid balances, confirmed manual payments without booking IDs, and overlapping booked intervals. No additional schema changes justified by these checks. Audit implementation exit accepted with outstanding gates: booking privacy activation at compatible production deployment, broader anonymous CRUD/security review in 2.14, full concurrency 2.5/5.4, workflow QA and backup/restore 6.5. Migration history is an inventory, not a reproducible clean restore baseline. Missing auth FK on public.users deferred to account lifecycle review 2.2; no current orphans. Next active task 2.2 customer authentication and account security. Do not mark deferred gates complete.


### Task 2.2 — authentication frontend corrections
Commit 744a745ab876c08895587abed475b9bbd2386211 modifies src/App.jsx: both signup paths require session and user before logged-in UI; email_verify success URL requires server RPC confirmation. Readback verified. Deployed berry-verify-email v8 inspected: hashed random token, 30min expiry, JWT validation, per-user resend delay. No backend changes. Preview deployment dpl_Gq6w69LaFpozLZ6z3oWyzmrYufSk initially BUILDING; runtime verification pending. Auth configuration and password reset/session lifecycle testing remain. Next verify preview and authentication settings; no production promotion.


### Task 2.2 — session data guard
Commit 2dffc22c6c24c11c1919d1d63b1d579a5c8cd65d adds session identity guard for profile and booking history requests and clears these on identity changes. Readback verified. Auth aggregate: seven accounts confirmed in Auth, all have password credentials; separate custom email verification unchanged. Auth configuration not exposed by connector. Runtime logout/account-switch and password recovery tests pending. No database change or production promotion.


### Task 2.2 — customer authorization tests
Rollback-only SQL under authenticated non-admin identity: zero other profiles, bookings, ledger rows visible; direct own balance increase and is_admin escalation blocked. No persistent changes. Booking-slot public privacy gate remains deferred as documented. Next manual Auth configuration review and browser login/logout/account-switch/password recovery checks; connector does not expose Auth configuration or interactive browser. Task remains active.


### 2026-12-12 — Task 2.2 SMTP deferral
Dashboard screenshots confirm custom Auth SMTP disabled, mandatory email confirmation and anonymous sign-ins disabled, secure email change enabled, minimum password length 6, secure password change disabled, production reset redirect configured. Signup toggle and fourth redirect not verified. Owner approved deferring Auth SMTP and recovery testing because client Gmail access unavailable. Mandatory completion gate before turnover (2.2 outstanding, 5.8/6.4 verification); preserve existing Edge Function SMTP. No settings changed. Next align frontend password validation and assess secure password change compatibility before shared Auth settings changes.


### Task 2.2 — password validation alignment
Commit 60cce681a53e2a01170d54d4ccefa62b7e476a87 adds shared minimum eight characters to both signup paths and reset form; existing login unchanged. Source readback verified. Shared Auth minimum remains six until compatible production frontend and explicit approval; secure password change remains pending recovery/reauthentication compatibility. SMTP and recovery test deferred by user. Next verify preview build and assess recovery compatibility; no production promotion.


### Task 2.2 — secure password change compatibility
Source review confirms resetPasswordForEmail and updateUser({password}), no explicit reauthentication/nonce flow; separate admin storage key. Recommend retaining current secure password change setting until recovery/reauthentication tests after SMTP access. No configuration changes. Task 2.2 remains open; browser session tests and signup/redirect verification outstanding. Initial read-only dependency inventory: is_admin and four berry_admin RPC signatures deny anonymous execute, allow authenticated execute; internal authorization must be tested in 2.3. Next run browser session checks or obtain approval to defer remaining 2.2 runtime checks to QA before advancing.


### 2026-12-12 — approved transition to Task 2.3
Owner approved deferral of remaining 2.2 browser authentication tests to Phase 5 (5.8), SMTP/recovery and backend password settings to mandatory pre-turnover gates (6.4/6.9). Task 2.2 implementation reviewed, not fully complete. Active task 2.3 administrator authentication and authorization; verify internal RPC authorization, admin session and payment approval protections. No configuration changes.


### Task 2.3 — initial admin authorization audit
Rollback tests ordinary authenticated customer denied four admin RPCs (customer action/history, walkin/multi). Manual payment review and six settings/request RPCs deny anon/authenticated execute; internal admin checks verified. Deployed edge source inspected for manual payment review, reservation review, booking mode, payment settings, QR management and feedback reply: actor derived from authenticated user and admin authorization at edge or database. No runtime HTTP tests yet. Next audit direct admin table/storage policies and frontend admin session handling; no changes applied.


### Task 2.3 — direct access and admin session review
Six settings table update attempts under customer role affected zero rows or were denied, rollback-only. First test had incorrect test-account column, corrected and rerun successfully. Storage buckets private except avatars; signed URL endpoint checks pending. Commit e40b9f281676fd6a3f39cbc4cce47bbddb7f099c adds admin revalidation on focus and every 30 seconds, clears access on session loss, guards stale polling responses. Source readback verified; runtime session tests pending. Next verify build and inspect signed URL authorization. No database changes or production promotion.


### Task 2.3 — sensitive file authorization
Deployed manual review endpoint validates authenticated nonanonymous admin before issuing receipt signed URL (300 seconds); manual checkout QR URL scoped to own payment, max 300 seconds; proof upload checks payment ownership. Admin feedback and QR signed URLs use admin storage policies. Rollback read test ordinary customer: sensitive storage objects 0, other payments 0, feedback 0, replies 0. Existing sensitive objects present (2 receipts, 1 feedback image, 2 QR). Source and database checks passed; actual signed URL issuance/expiry and browser tests pending QA. No application or database changes. Next verify admin positive access and session lifecycle, then assess task exit.


### Task 2.3 — positive administrator access verification
Existing administrator identity simulated under authenticated role in rollback transactions. is_admin true; visible courts 1, bookings 15, manual payments 7, payment channels 3, feedback 14, feedback images 1, QR images 2; admin customer history returned 11 rows; no-op court update affected 1 row and rolled back. No persistent changes. Prior admin session commit e40b9f281676fd6a3f39cbc4cce47bbddb7f099c Vercel READY preview courtflow-3xh6c4tq0-iseany.vercel.app. Backend authorization audit passed tested scope; browser login/logout/revocation, live endpoint and signed URL tests outstanding. Recommend consolidation into mandatory 5.2/5.8 QA with owner approval before advancing 2.4. Task 2.3 not fully complete.


### 2026-12-12 — approved transition to 2.4
Owner approved moving remaining 2.3 browser login/logout/revocation, live endpoint and signed URL tests to mandatory Phase 5 QA (5.2/5.8). Task 2.3 backend audit passed tested scope, not fully complete. Active task 2.4 court availability and booking engine. Preserve approved booking and manual GCash rules.


### Task 2.4 — booking validator ambiguity discovered
Calendar reconciliation expected 10 actual 10 missing/extra 0; one active court 10:00–17:00. Both validator overloads deny direct customer/anon execution. Rollback validation test failed with PostgreSQL 42725 ambiguous four-argument call; five-argument overload has DEFAULT false. Existing four-argument callers include walkin/multi, legacy hold/balance, test intent, request review/submit and manual payment initiation. No changes applied. Next inventory other overlapping defaults, reproduce with typed arguments and stage reversible correction preserving Admin View and legacy callers; test before shared backend activation. Remaining validator acceptance tests pending.


### Task 2.4 — overload correction staged
Five overlapping defaults identified: validate_booking, create_hold, pay_balance, start_manual_payment_quoted, submit_request. CREATE OR REPLACE cannot remove defaults (42P13). Transactional DROP RESTRICT/recreate of longer signatures only, unchanged bodies, postgres ownership and service-role-only grants, passed rollback test; both validator signatures returned 900 for [10,12,15] with explicit false for longer version. Staged supabase/pending/booking_overload_defaults.sql commit 025e9b64c82f69b0f8e41394580d2a722807b6fc and inverse supabase/recovery/booking_overload_defaults.rollback.sql commit b31231efad7566fa87a20ef05495a45ef5ac477c, both readback verified. No persistent DB changes. Next owner approval for shared backend migration, verify overloads/ACL and remaining booking workflow tests. Full Admin View true and end-to-end workflows not tested.


### 2026-12-12 — booking overload correction activated
Owner explicitly approved shared Supabase migration booking_overload_defaults. Preflight matched five original definitions and ACLs to staged recovery and migration scripts; apply returned success. Postcheck all ten signatures have zero defaults, anon/authenticated execute denied; service_role retained for recreated signatures, shorter submit_request remains denied. Both validator signatures returned 900 for three nonconsecutive hours (explicit false on longer). Rollback-only negative tests rejected duplicate, outside-hours, invalid hour, four slots and past dates. No frontend deployment or booking data changes. Task 2.4 remains active; next verify closures, advance limit, active holds and actual booking RPC workflows, including Admin View true; recovery script retained.


### Task 2.4 — advance booking limit
Rollback-only validator test rejected date one day beyond configured advance booking horizon with expected error. No persistent database changes. Next verify closures and reservation hold workflows. Turnover readiness remains unverified.


### Task 2.4 — consolidated closure and hold tests
Rollback-only tests passed full-day, partial-time and recurring weekly closure rejection, adjacent hours accepted, calendar blocks active holds and payment_pending even after expiry, excludes expired unpaid and released holds. No persistent changes. Next actual booking RPC workflow verification (walk-in, hold creation and Admin View authorization); payment settlement and concurrency remain 2.7/2.5 and Phase 5. Owner requested timeline-aware execution and consolidated milestone reporting; no roadmap or scope change.


### Task 2.4 — actual booking RPC tests
Rollback-only admin identity multi-hour walk-in RPC created two booked slots, total 600, calendar blocked both and overlapping walk-in rejected. Current mode manual_approval; tested seven-argument quoted manual payment RPC with eligible customer and enabled channel, explicit Admin View false, three nonconsecutive hours, expected amount including configured fee, awaiting_payment record and three calendar holds verified. No persistent data or mode changes, no real payment or email. Next verify Admin View true authorization and maintenance behavior; automatic hold flow deferred as inactive legacy mode, concurrency and settlement remain 2.5/2.7. Browser QA outstanding.


### Task 2.4 — backend verification exit
Rollback test maintenance_booking status rejects ordinary validator and permits explicit trusted Admin View true, returns 300. Deployed berry-manual-checkout shared requireBookingAccess source validates admin token, admin role, confirmed customer email and allowlist before passing flag; live HTTP/browser tests remain 2.11/5.7/5.8. Task 2.4 backend scope verified; no persistent changes. Proceed to 2.5 conflict prevention; actual concurrency remains outstanding, payment settlement 2.7, pricing 2.6. Inactive automatic payment hold path not exercised; automated payments deferred by approved scope. No claim of full end-to-end completion.


### Task 2.5 exit / 2.6 entry
Owner approved retaining simultaneous booking test as mandatory 5.4 QA; existing unique indexes and reciprocal triggers verified active, zero current booked/hold conflicts. Concurrency not certified. Active task 2.6 pricing and operating hours; owner-approved customizable hourly rate, initial 300, historical amounts preserved. Audit before changes.


### Task 2.6 — pricing draft staged
Audit found hardcoded 300 in both validators, both balance functions, multi walk-in, deferred test payment confirmation and customer/admin UI. Manual confirmation uses stored rental_amount. Draft per-court hourly_rate positive finite two decimals default 300, validator and balance/multi walk-in slot pricing changes staged at supabase/pending/court_hourly_rate.sql adb24d2d05c30aabe9547258b19faf03799d01a4; recovery script 453f2600c6aa93f9922a969c44dc1b1b0b8de4b3 (do not drop configured rate without backup/approval). Both verified readback. Rollback test default 900 and changed 350.50 rate total 1051.50 passed. Draft not activation-ready: verify legacy automated fee rounding compatibility, quote snapshots, rate-change authorization, all active paths and old frontend compatibility; keep rate 300 until compatible frontend production rollout. No persistent database changes. Next refine migration and test walk-in/balance/manual quote and historical amounts, then compatible UI.


### Task 2.6 — walk-in pricing verified
Existing courts RLS permits public reads and admin-only updates. Refined staged migration to retain legacy automated whole-peso rounding while balance/manual rental base retains cents; commit 8588210cf71519291c9b4bd62acfd60051156f5a readback verified. Initial test harness SQL dollar quoting failed, corrected and rollback test passed: rate 350.50, two-hour walk-in total and slot sum 701; rate changed to 400, prior total and slot sum unchanged, new one-hour quote 400. No persistent changes. Next balance and manual quote snapshot tests, role-based rate update test, compatible frontend integration and activation gate. No actual rate change authorized.


### Task 2.6 — balance, manual quote and rate authorization tests
Staged migration rollback tests passed: rate 350.50, two nonconsecutive balance hours total/slot sum 701, temporary balance 2000→1299, ledger debit -701; manual quote at 350.50 plus configured fee retained amount and rental_amount after rate changed to 400. Authenticated ordinary customer update affected zero courts, admin update affected one, negative rate rejected. No persistent changes or real payments. Next inspect frontend pricing reads and stale quote behavior, operating hours validation and legacy compatibility; activation requires explicit shared DB approval, keep live rate 300 until compatible production rollout. Manual settlement and browser QA remain outstanding.


### Task 2.6 — compatible pricing display integration
src/App.jsx commit c12ddbd816c4cc86029739bd186bf59dd72c1df2 readback verified. Customer court load and admin court settings load select full existing court row to support optional hourly_rate before migration; default 300 fallback. Customer base total rounded to cents, checkout rate and court information dynamic, walk-in estimate dynamic. No rate editing enabled yet; stale quote/refresh and operating hours checks remain. Vercel lookup by commit returned no deployment yet, build/browser verification outstanding. No production or database changes. Next verify deployment and finish safe rate editing/activation sequencing.


### Task 2.6 — admin rate editor committed
src/App.jsx commit 9adb74d3df711df594d4c67b8e4fde48eec2b00a readback verified. Settings > Operating hours includes rate editor, positive two-decimal validation, confirmation, optimistic compare against saved rate, response verification and disabled state when column absent. Build/browser verification pending. Shared DB activation not performed; enabling column enables preview editor, so keep actual rate 300 until compatible production rollout. Next verify build and stale quote safeguards before activation approval. No production changes.


### Task 2.6 — stale balance quote protection
Deployed pay-with-balance ignores existing frontend amount field; GCash already validates expected amount. Staged service-role-only berry_pay_balance_quoted RPC in supabase/pending/balance_price_quote.sql commit 690f78ad5212913878b707c6cfa6952c9bfb3770 readback verified. Rollback test with staged rate migration: 300 quote rejected at 400 rate, balance unchanged 2000, correct 400 quote accepted leaving 1600. No persistent changes. Next stage Edge Function routing and frontend price refresh/error handling, audit legacy clients and walk-in stale estimates, verify deployment, then shared DB activation approval. Vercel editor commit lookup still no deployment. Keep actual rate 300.


### Task 2.6 — balance endpoint and stale quote UI staged
Main frontend already sends amount: basePrice. Staged pay-with-balance endpoint validates positive finite amount and calls quoted RPC with expected amount, preserving auth/admin-view checks; pending source eb00e58f64a343c972d9fa10a7ca0b29e830338f, recovery source a8ebeeaec89dbaab803fa6332a9e609595b9e578, shared helper c3b511470ce141f08605bf354b8cce93d28251cb. Frontend f98c562d3336fd03f9f6b347f475b0dd39c517b5 handles stale balance quote by refreshing court settings and requiring review, no automatic retry. All readback verified. No endpoint deployed or DB activated. Next verify build, stale manual/walk-in UX, operating hours and safe rate activation gate. Actual rate remains 300.


### Task 2.6 — Vercel deployment quota blocker
Explicit preview deployment of f98c562d3336fd03f9f6b347f475b0dd39c517b5 to courtflow project prj_EWrIo2JFBUuZnIiP7yb2UrhgF758 in iseany rejected HTTP 402 api-deployments-free-per-day (more than 100), retryAfter 86400 seconds. No deployment created or production change. Retry after quota reset; batch commits/deployments where practical. Continue backend verification without activating rate changes until compatible preview verified.


### Task 2.6 — operating hours verification
Staged hours constraint cb89ee04f9d4ce042f8c262badd01ca35fd24b and rollback 4ed2392d7724eca4139c44af5b5e737a424d31d8 verified. Rollback tests rejected reversed, sub-hour and midnight closing settings; valid 09–18 accepted. Initial schedule/payment test failed correctly on proof-required constraint. Corrected rollback test created manual quote, changed opening 10→11, verified hold and rejected new outside-hours quote, inserted temporary receipt metadata (not actual uploaded file), invoked real proof and review RPCs, verified booked slot, changed opening to 12 and verified calendar RPC still returned booked slot. Passed; no persistent changes. Browser visibility of outside-hours reservations and fractional-hour alignment remain unverified. Next address schedule UI alignment and rate activation gate; Vercel quota remains blocker.


### Task 2.6 — calendar and full-hour schedule validation
Frontend 22e56643813c1f19d14f95f9fd8328e5319a0357 retains occupied hours in admin calendars and rounds customer opening upward. Frontend 245cad189c2121deccdc1747d889e5f74fb3f401 rejects windows without full hourly slot and closing after 23:00. Updated pending hours constraint 2dea3ef11e1b0262f3c0a8ed1cc5496e831860cf matches full-slot rule; rollback test 10:30–11:30 rejected, 10:30–12:00 accepted. All source readback verified. No persistent DB changes. Build/browser pending Vercel quota. Next enforce rate activation gate and check walk-in price quotation before requesting activation approval.


### Task 2.6 — rate gate and walk-in quote
Staged supabase/pending/rate_activation_and_walkin_quote.sql f6df2ad6dcf9dbee6163cf89bcd7e33720863f53 readback verified. Rollback test with rate migration rejected rate 400 under temporary check hourly_rate=300, rejected walk-in quote 500 for two hours, accepted 600 and verified recorded total. No persistent changes. Next integrate walk-in quoted RPC and explicit UI activation gate with compatible fallback, stage recovery, verify build after quota reset. Shared activation requires approval; no rate change until production compatibility verified.


### Task 2.6 — integrated staging checkpoint
Frontend quoted walk-in and explicit activation flag 3f80c0e7a3625cabf759e9bf6b5c6fda98e3bbb6; DB flag lock a96fdae6023f21c36e6ccf3f2a66a4f5d8e4a755; recovery 4e090ae5aa75d0379cc62defdd47d6d2f6b33d72, readback verified. Combined rollback execution of court_hourly_rate, balance_price_quote, court_operating_hours, rate_activation_and_walkin_quote succeeded, rate 300, editing false, hours 10–17. Main still hardcodes 300. No persistent changes. Await explicit shared DB activation approval; retain rate lock through production compatibility and QA. Vercel quota blocks frontend build verification. Balance edge deployment and recovery sequencing outstanding.


### Task 2.6 — approved shared database activation
Owner explicitly approved four staged database updates with rate locked. Applied migration locked_configurable_pricing_and_operating_hours successfully to uxmhsigqahdsgianqlof. Postcheck rate 300, rate_editing_enabled false, hours 10–17, three validated guards and two quoted RPCs installed. No frontend promotion or automated payment activation. Next verify legacy compatibility and deploy compatible balance endpoint after recovery preparation; frontend build/browser verification remains blocked by Vercel quota. Keep variable rate locked until production compatibility and explicit rollout approval. Task 2.6 remains open.


### Task 2.6 — balance endpoint activation
Legacy and current validators returned 900 for three nonconsecutive slots after migration. Owner approved shared pay-with-balance replacement. Preflight deployed v21 entrypoint matched recovery source and helper matched staged helper. Deployed v22 ACTIVE, source and helper readback exact, verify_jwt false unchanged (function authenticates bearer token). No frontend promotion or rate unlock. Runtime HTTP/authenticated booking QA outstanding; Vercel quota remains blocker. Next verify endpoint runtime and development build, then assess 2.6 exit with rate unlock deferred to approved production rollout.


### Task 2.6 — post-activation authorization and runtime review
Live RPC ACL audit: quoted balance anon/authenticated denied, service_role allowed; quoted walk-in anon denied, authenticated allowed with internal admin check. Rollback test ordinary authenticated customer invoking quoted walk-in rejected insufficient_privilege. Runtime log query for pay-with-balance returned no matching events; not evidence of successful HTTP execution. Authenticated endpoint and browser QA still required. Recommend owner-approved transition to 2.7 with explicit outstanding 2.6 QA gates; retain rate lock until compatible production rollout. No persistent database changes.


### Approved transition 2.6 → 2.7
Owner approved advancing to 2.7 semi-automated GCash verification. Task 2.6 backend implementation verified within tested scope; final acceptance remains open. Mandatory Phase 5 QA: authenticated balance endpoint, stale quotes, walk-in and customer calendar browser tests, build verification. Rate stays locked at 300 until approved compatible production rollout. Active task 2.7: audit manual payment state transitions, proof ownership, amount matching, expiry and duplicate confirmation before changes.


### Task 2.7 — manual payment integrity audit
Seven existing manual records: two confirmed, two expired, three cancelled; zero confirmed amount/link mismatches, missing proof in awaiting verification, or duplicate booking links. Unique hold group, booking ID and normalized channel/reference partial index present. Only GCash enabled; Maya and bank transfer disabled. Cross-channel duplicate protection revisit before enabling additional channels. Rollback test using actual proof and review RPCs with temporary receipt metadata rejected ordinary customer approval and incorrect received amount; correct approval succeeded, repeat returned same booking ID and exactly one slot. No persistent changes. Next test duplicate reference reuse, expiry and rejection/release, proof ownership. HTTP/browser QA remains pending.


### Task 2.7 — duplicate reference, rejection and deadline tests
Rollback test using real manual quote/proof/review RPCs and temporary receipt metadata: confirmed reference reuse with uppercase and surrounding spaces rejected unique_violation; alternate reference accepted; admin rejection set rejected status and removed slot from availability RPC occupied results; new quote for released slot succeeded; proof after simulated expired deadline rejected. No persistent changes. Next verify proof ownership, expired hold cleanup and rejection notification behavior. Actual receipt upload, HTTP and concurrent request QA outstanding.


### Task 2.7 — ownership and pending-proof cleanup verification
Rollback test using actual RPCs: second customer proof submission and cancellation denied Reservation unavailable; owner cancellation after proof denied; simulated elapsed payment deadline and hold expiry followed by actual berry_expire_unpaid_holds preserved awaiting_verification and occupied calendar slot. All assertions passed; no persistent changes. Temporary receipt metadata only. Next verify unpaid expiry releases slots and notification behavior; scheduled job execution and browser/HTTP QA outstanding.


### Task 2.7 — unpaid expiry and cancellation
Rollback test actual quote, expiry and cancellation RPCs: initial occupied slot verified, simulated deadline and hold expiry, cleanup marked payment expired and released hold, calendar no longer occupied, new quote same slot succeeded, owner unpaid cancellation released slot. All assertions passed. No persistent changes. Scheduled execution not yet verified. Next inspect confirmation/rejection notification and reconcile payment records.


### Task 2.7 — consolidated database verification
2026-12-12: Actual RPC assertions passed for repeated approval returning original booking, unauthorized approval, expired/foreign proof rejection, expired approval rejection, incorrect amount rejection, correct 300 payment creating booked slot and confirmation queue, normalized duplicate reference rejection, rejection releasing hold without booking or confirmation queue, and valid proof metadata transitioning to awaiting_verification/payment_pending. Synthetic fixtures rolled back; no real upload, email delivery or persistent data changes. Initial fixture errors (generated rental_amount and proof return type) corrected and rerun. Retain existing architecture. Outstanding: scheduled execution, actual upload, HTTP/browser and email delivery QA; Vercel quota blocker. Backend tested scope passed; full acceptance remains open. Next assess transition to 2.8 account balance integrity with outstanding gates preserved.


### 2026-12-12 — Task 2.8 verification record
Rollback-only tests passed balance reconciliation (7 accounts, zero mismatches or negatives), correct booking debit, insufficient funds rejection, conversion credit and duplicate rejection, past and within-12-hour conversion rejection, admin credit/deduct and overdraft rejection, freeze/unfreeze, ban/reinstate, suspension and unauthorized adjustment rejection. No persistent database changes. Audit table structure verified; transaction-level audit assertion not certified (tool restriction). Concurrent sessions and authenticated browser QA remain outstanding. Vercel quota is no longer a confirmed blocker: three READY development previews independently verified, latest observed commit 30852e6, courtflow-fe4qqcipt-iseany.vercel.app. Task 2.8 remains active pending audit verification and acceptance-gate disposition; no production promotion.


### Task 2.8 — authenticated administrator adjustment QA
Owner tested credit and deduction in development preview 30852e6. Balance 1006 → 1016 → 1006. Actual Supabase audit before/after and matching signed ledger entries verified for both actions; deduction actor recorded. Original balance restored; intentional audit and ledger records retained. Administrator adjustment browser QA and audit transaction verification passed. Remaining: independent concurrent financial transactions and customer-side authenticated browser QA. No production deployment. Task remains open pending remaining gates.


### Task 2.8 — customer balance browser verification
Owner confirmed authenticated customer view shows restored PHP 1006 balance and both recent +10/-10 administrator adjustments in transaction history. Customer balance synchronization and history QA passed by owner report. Independent concurrent financial transaction testing remains outstanding; do not certify concurrency or full task closure. No additional financial adjustments or production promotion.


### 2026-12-12 — Approved transition 2.8 → 2.9
Owner approved deferring independent simultaneous financial transaction testing to mandatory Phase 5.4 (also financial QA 5.5). Task 2.8 backend milestone exit accepted: sequential financial safeguards, administrator audit/ledger and customer/admin balance UI checks passed as recorded; full acceptance remains awaiting concurrency verification. Test isolated simultaneous spending and duplicate conversion, reconcile ledger and booking outcomes before turnover. Active task 2.9 rescheduling and cancellation rules; inspect existing server enforcement of ownership, 12-hour cutoff, atomic slot movement, availability and historical amounts before changes. No production changes.


### Task 2.9 verification progress
Rollback-only authenticated tests passed: successful move, price preservation, price mutation denied, foreign ownership denied, occupied slot denied, outside hours denied, past reservation denied, partial closure denied. Held-slot transaction test blocked by execution safety checks; do not retry blocked operation. Upcoming exact 12-hour boundary remains untested. Deployed reschedule-booking v9 and berry-cancel-unpaid v12 active, JWT enabled; source inspected. Cancellation source missing at expected GitHub path; reconcile source inventory. Potential Admin View maintenance mismatch: endpoint allows authorized maintenance_booking but customer trigger requires active court; verify in 2.11. HTTP/browser and cancellation integration remain open; prior 2.7 cancellation and 2.8 conversion evidence retained. No persistent database changes or deployment. Active task 2.9.


### Task 2.9 — cancellation source recovery
Restored deployed berry-cancel-unpaid v12 unchanged to supabase/functions/berry-cancel-unpaid/index.ts, commit 05f2ea48b2b2047af22b08c0c59ad51fd2be325b. Exact source equality verified by fetching both copies. No deployment or database changes. Remaining acceptance gates unchanged.


### Approved transition 2.9 → 2.10
Owner authorized milestone advancement. 2.9 backend verified within recorded scope, cancellation source restored and prior cancellation/conversion tests credited. Full acceptance remains open: exact upcoming cutoff, held-slot rejection (tool blocked), authenticated HTTP/browser integration mandatory 5.1/5.4/5.5; Admin View maintenance mismatch investigate in 2.11. Active task 2.10 customer restrictions and account management; credit prior 2.8 tests and inspect remaining enforcement paths. No production changes.


### Task 2.10 — restriction enforcement audit
Installed function source confirms booking restrictions in manual checkout, balance checkout, rescheduling and conversion; balance freeze blocks spending but not GCash or conversion. Existing proof and unpaid cancellation retain ownership/status/deadline checks without new-booking restriction. All inspected financial RPC overloads deny authenticated and anonymous direct execution; admin action requires internal admin authorization previously transaction-tested. Restriction and admin audit tables have RLS enabled and deny authenticated SELECT/INSERT/UPDATE/DELETE and anonymous SELECT. Prior 2.8 rollback restriction and audit tests credited. Workflow-level runtime tests remain pending. No database or production changes.


### Task 2.10 backend exit / 2.11 entry
Owner authorized independent verification and advancement. Rollback-only actual quoted checkout RPC tests passed: banned GCash and balance denied, suspended GCash denied, frozen balance denied, expired suspension with frozen balance ordinary booking eligibility allowed. Prior 2.8 restriction/admin audit tests and 2.10 ACL/source audit credited. Full positive GCash checkout with freeze, restricted reschedule/conversion runtime and authenticated browser tests remain mandatory Phase 5. Backend milestone exit within tested scope; active 2.11 maintenance modes and Admin View authorization, investigate reschedule trigger mismatch. No persistent database changes or production promotion.


### Task 2.10 remaining database acceptance tests
Rollback-only tests passed: frozen balance permits actual quoted GCash checkout creating awaiting_payment; banned conversion RPC rejects at restriction guard before slot validation; banned authenticated customer UPDATE of temporary paid booking slot rejects with Customer booking access restricted. No persistent changes or money transfer. Remaining gate: authenticated browser workflow testing; 2.10 remains active per owner direction.


### 2.10 browser finding and fix
Owner reported first four restriction checks passed; screenshot showed frozen balance still selectable. Owner confirmed cleanup and authorized fix. App.jsx commit ddd1c41b9bcd01e337f7f8b622e0c28733689f7c gates balance availability on loaded restriction and unfrozen state, clears stale selection, labels frozen state, preserves GCash and backend checks. Committed source readback verified; Vercel lookup by SHA returned no deployment yet. Build and browser retest pending; task remains active. No production promotion.


### 2.10 acceptance closure / 2.11 entry
Owner confirmed corrected browser behavior after requested freeze/unfreeze retest (interpreted as passing both and GCash availability). Prior owner first four checks passed; rollback database acceptance tests passed. Fix ddd1c41 deployed to preview dpl_A4vpRCMcnQ71tQuGTGyjREVmdMB1, READY verified. Automatic deployment trigger cause unresolved; manual preview successful. 2.10 complete within acceptance scope; general Phase 5 regression remains. Active 2.11 maintenance modes and Admin View authorization. No production promotion. Test account cleanup after final retest not explicitly confirmed.

- Owner approved deferring 2.11 runtime/deployment acceptance; no activation. Proceed to 2.12 email audit.

### 2.12 scheduler and email security audit
24h cron evidence: reminders 96/96, reconciliation 1440/1440, manual confirmations 1440/1440 succeeded; paddle launch job inactive. Cron success is not SMTP acceptance. Deployed manual confirmation worker v9 validates worker secret, confirmed payment/verified recipient, conditionally claims pending rows before SMTP and marks accepted/uncertain; queue currently empty. Reminder RPC not executable by anon/authenticated, filters booked upcoming hour and opted-in users. Deployed send-reminders v18 lacks request authentication and claims only after SMTP (duplicate risk). Legacy send-status-email v17 and send-confirmation v24 have JWT verification disabled and accept arbitrary recipient/content without authorization; development App.jsx still calls status endpoint without auth in customer/admin paths. Critical email abuse risk; no live abuse test or customer mail sent. Next: stage server-authorized booking-derived notifications, secret-authenticated reminder worker with atomic claim, verify compatibility with main and all callers, and plan safe coordinated rollout. Keep manual confirmation worker intact. SMTP delivery and client Gmail access remain mandatory QA. No live changes.

- 2.11: executed staged and post-activation rollback tests as recorded in checkpoint; applied previously authorized restricted_admin_view_rescheduling; deployed reschedule-booking v10 ACTIVE JWT enabled and exact source verified. No maintenance activation persisted or frontend promotion; authenticated browser acceptance remains.
- 2.12: staged transactional email outbox ec8ef78/e71ab67, worker f0e5cf2, legacy finalizer dispatch 2cd04d7, retirement stub 23816d6, scheduler 501ace9, pause 0a23946, runbook 7001b7d. SQL rollback tests passed including actual authenticated customer status trigger, duplicate claims, opt-out and uncertain state; scheduler rollback test passed. Exact worker blob ca29b15 passed 11 mock tests with zero network calls. Archived exact previous live source versions in staged/recovery. No email cutover, real SMTP, or production frontend changes. See checkpoint for next approval and remaining gates.

### 2026-12-12 — 2.12 secure email activation
Owner explicitly approved shared Supabase email cutover and verification. Preflight: no upcoming reminders, no pending/sending manual confirmations, one existing worker secret, two legacy pending payments dated July 2–3 with none in preceding hour; left all financial records unchanged. Applied migrations secure_booking_email_outbox and secure_booking_email_scheduler successfully. Deployed berry-send-booking-events v1 and notification-only finalize-booking v23; exact source matches staged proposals. Retired send-status-email v18, send-confirmation v25, send-reminders v19 using inert HTTP 410 stubs; source readback matched and actual unauthenticated requests returned 410 (request IDs 30607–30609). Worker without secret rejected 401 (30605); authorized empty-queue worker HTTP 200 (30612), accepted/uncertain/skipped/recordFailures all zero. New cron every minute active; old reminder cron inactive; first cron run succeeded and corresponding HTTP 200 (30611). Existing manual GCash confirmation v9 and its cron unchanged and active; reconciliation remains active and paddle launch inactive. Live ACL: authenticated queue read false, anon claim false, service update true. Post-activation rollback test passed actual authenticated rescheduling, booking price/reminder reset, event generation, duplicate no-op/claim suppression and customer queue-read denial. No test mail sent or fixture persisted; zero outbox rows afterward. Canonical GitHub sources synchronized: status 0856e10, confirmation f4ad70e, reminder d8f04e3, finalizer 7c1bd3c. Older frontend still calls retired status endpoint (harmless 410; notifications now generated from database); remove obsolete requests during functional cleanup. No production frontend promotion. Two identified email defects remediated at implementation and tested scope; independent concurrency, controlled actual SMTP/inbox delivery, failure recovery monitoring and browser integration remain mandatory. 2.12 awaiting verification, not fully complete; next controlled approved test-account delivery. 2.11 browser acceptance still outstanding. No 2.13 advancement yet.

### Backend verification progress — email and existing Paddle Rentals
2.12 live scheduler now 8/8 successful; no outbox rows. SMTP diagnostic endpoint is intentionally retired (v10), and approved non-admin test account has zero eligible upcoming paid slots; controlled real delivery still outstanding. No test mail sent or booking created. While frontend deployments deferred, inspected existing 2.13 implementation and ran rollback-only tests: unverified subscription denied, verified own subscription succeeds, duplicate rejected, foreign insert/read/delete denied, own unsubscribe succeeds, non-admin launch denied, admin premature launch denied; temporary test-only enabled flags allowed admin launch queue, excluded approved test account, rejected second launch. All rolled back; final public_enabled=false, booking_addon_enabled=false, campaign/delivery counts zero, launch cron inactive. Worker v9 source validates secret, explicit enable flag, campaign/readiness, atomic conditional claim, live subscription/verification and test-account exclusion, no automatic repeat after attempted SMTP. No live launch or feature expansion. 2.13 existing backend verified within this database scope; full browser/SMTP acceptance pending. 2.12 remains awaiting actual delivery; no formal phase advancement. Next combine controlled email delivery and 2.11 browser acceptance with next permitted preview milestone; obtain confirmation of a controlled inbox before sending a test email. No production changes.

### Approved 2.12 QA deferral / 2.14 active
Owner approved moving actual SMTP delivery and independent email concurrency verification to mandatory Phase 5.6 and 5.4/5.8, not waiving them. Existing 2.13 subscription backend rollback tests credited; browser and launch delivery remain deferred QA, actual rentals and launch inactive. Active 2.14 backend security and error handling, last Phase 2 task. Initial audit: all 29 public ordinary tables have RLS enabled; security advisor reports 8 intentional no-policy tables, pg_net extension placement warning, 1 intentional anonymous calendar definer, 16 authenticated definer warnings requiring function-by-function review, leaked-password protection disabled (Auth preturnover gate). Anonymous private table query failed permission denied is_admin, not a data disclosure; excess anonymous table-level grants remain defense-in-depth issue. Profile protected fields trigger inspected and retains restrictions. Calendar RPC returns only start_time/is_mine. Staged 2.14-anon-least-privilege.sql removes unnecessary anonymous private table reads/writes and public-table writes; rollback test passed, retaining public courts, closures, legacy booking slots, paddle catalog/settings and calendar RPC. Not applied. Next: review exact ACL recovery, compatibility and sensitive RPC authorization/legacy Edge endpoints before shared migration approval. No production change. Booking-slot privacy gate remains at compatible production release. Do not claim Phase 2 completed.

### 2.14 privileged RPC review and remaining security work
Reviewed live authenticated definer sources and ran rollback runtime checks using an ordinary customer: 10 unauthorized calls denied (customer audit, three walk-in variants, four event functions, booking-window setting, foreign-customer booking guard); foreign profile, booking and balance rows not visible; own restriction/verification/activity RPCs callable. Prior admin action and paddle launch tests credited. is_admin exposes admin boolean for supplied UUID to authenticated roles; review minimal exposure with RLS dependencies, not a demonstrated privilege escalation. Legacy availability RPC intentionally public, limited output. Exact anonymous grant recovery committed 8bf7906; rollback round-trip passed, other roles unchanged and original grants restored. Proposed least-privilege migration remains unapplied awaiting explicit shared-backend approval. Additional material finding: old create-payment v24 returns 410; create-payment-v2 v20 unconditionally pauses checkout after auth. Legacy check-payment v21 and finalize-booking v23 still lack caller authentication; old webhook v21 uses older settlement/signature logic. Development uses v2 endpoints; main still references legacy finalizer and retired create-payment. Two non-test pending payments dated July 2–3 remain unlinked to bookings, not touched; 7 test completed linked and 1 test cancelled. Do not retire settlement/recovery or alter financial records until legitimate historical payments independently reconciled and safe compatibility approach approved. No provider calls made. Next: narrow anon grant activation approval; investigate ownership/retirement of legacy payment endpoints and safe reconciliation, then complete 2.14. No frontend deployment. No Phase 2 closure claimed.

### 2.14 activated security hardening and legacy settlement retirement
Owner authorized fixing identified issues. Applied restrict_anonymous_table_permissions from staged SQL bc9f03b; exact inverse 8bf7906 retained. Postchecks: zero public tables with anonymous table-level write privileges; all 30 public tables (including new review table) have RLS enabled. Effective column audit identified one intentional exception, berry_feedback insert(category,email,message); source form uses it and rollback insert succeeded. No anonymous UPDATE/DELETE grants; public court/calendar/closures/catalog and legacy slot reads pass, private customer/payment/balance table reads revoked. Booking-slot privacy release dependency unchanged. Storage inventory: avatars public as designed; payment receipts/QR, feedback images, event posters private; scoped policies inspected, actual signed URL/browser tests pending Phase 5. Legacy two non-test pending rows are owned, unlinked, and past; no current/future pending rows. Archived check-payment v21 134631b, finalize-booking v23 cf912b8, webhook v21 a81bec9. Retired old check-payment v22 and finalize-booking v24 with HTTP 410; verified actual requests 30655/30656. Deployed legacy webhook v22 signed, mode-specific HMAC and timestamp validation, minimal durable deduplicated receipt for manual review; no settlement/provider queries. Applied legacy_payment_event_review migration; rollback tests service-only insert, unique event rejection and test mode passed. Live unsigned request 30657 returned 401; receipt count zero, actual signed event delivery remains untested. Canonical source synced a703698/fdbb9f5/ab9b579. Existing v2 test payment functions, manual GCash checkout/review/confirmation workers and cron unchanged; financial record counts unchanged. No money moved, no old records altered, no frontend deployment. PayMongo actual status unknown; no provider connector available. Mandatory reconciliation and signed-receipt QA documented in staged/2.14-legacy-payment-reconciliation.md. Engineering decision: retire unsafe historical automatic settlement while retaining signed event receipts, not a change to approved manual GCash rules. Remaining 2.14 security/error acceptance: verify active-reservation RPC/caller compatibility, storage signed URLs and Auth security gates; historical payment reconciliation before turnover; independent concurrency and browser QA retained. No Phase 2 completion claimed.

### 2.14 final backend implementation checks — 2026-12-12
Active-reservation caller uses berry-active-reservations v12, which validates the session and binds all hold/payment queries to authenticated user ID. Main and development App.jsx do not call legacy berry_my_active_reservations RPC; actual ordinary-role invocation denied due private hold table grant. No need to reopen hold access. Live no-token requests for active reservations, payment receipt review, QR management, proof submission and feedback reply (30670–30674) all returned 401. Ordinary-role storage metadata query showed no visible private receipts/QR/feedback attachments; actual signed URL and authorized HTTP/browser workflows remain QA. Identified verification email cooldown race and false-success token consumption; staged SQL 0d9ef23, archived prior v8 1125c8e, staged handler cbed9f2. Rollback tests verified claim, cooldown without token overwrite, already verified no resend and service-only ACL. Applied atomic_verification_email_claim migration; deployed berry-verify-email v9, exact source readback; created canonical source ff0685c after prior canonical path absent. Post-activation rollback conditional token consumption test passed once then zero rows on replay; no-token HTTP 401 (30679), live verified count unchanged (1), outstanding tokens 0. No test email sent or actual account changed. Same 60-second cooldown/30-minute link lifetime and existing auth policy preserved. No Vercel deployment. Remaining gates: authorized browser/HTTP and actual email delivery, independent concurrency, storage signed URL testing, Auth SMTP/password configuration, booking privacy production compatibility, signed legacy event and two historical payment reconciliations. Backend implementation work now ready for milestone review; 2.14 Awaiting verification, not full acceptance. Next recommended development milestone 3.1 customer registration/account management source audit after confirming implementation exit with retained gates; do not mark preturnover acceptance complete or waive financial reconciliation. User will need PayMongo dashboard access for historical reconciliation, no credentials shared.

### Phase 2 implementation exit / Phase 3.1 active
Owner approved proceeding after Phase 2 backend implementation milestone; all previously retained Phase 5/6 security, email, concurrency, booking privacy, Auth configuration and historical financial reconciliation acceptance gates remain mandatory. Not final backend acceptance. Active 3.1 customer registration and account management. Verified auth.users insert trigger handle_new_user creates public profile from name metadata and canonical email; existing minimum 8-character frontend new-password validation credited; server Auth password/SMTP gates unchanged. Inspected login/signup/membership, reset, profile, account history, verification and display-name flows. Corrected incomplete profile reads (avatar and created_at), stale login response guard, single customer identity event source, identity-keyed AccountView to prevent retained cross-account state, removed partial optimistic signup profile, refreshed verification on focus, initialized display name from current profile and checked affected row on save; added auth error/finally handling and cleared successful password inputs. Commit 51142de. Verification return now opens account view, preserves result until account identity is available/confirmed, removes handled query parameter, and reset handler recovers loading state on errors; commit 48e7f6a. Exact source readback six structural checks passed; no full build, browser or authenticated recovery test performed. Vercel preview deferred by owner; no backend changes this turn. 3.1 in progress; next check session logout/checkout isolation and registration/recovery validation, then source/build validation and consolidated browser QA. No production promotion.

### 3.1 account-session isolation and registration verification
Committed 37bda56: shared customer auth action lock, forced maintenance login (avoids stale register mode), trimmed email/name and registration validation, existing-member registration guard, common mobile/desktop logout with visible errors, local-scope customer logout (engineering decision: keep separately stored admin and other device sessions unaffected), identity changes clear previous account/profile/bookings/restrictions/checkout/receipt reference/reschedule and registration state while retaining guest selection on first login. Committed 5946a35: checkout and deferred QR polling ignore stale identity responses; balance request binds session identity before sending. No financial state changed. Actual exact source blob 40bdbe4ce91ba82024166ef76f1f91268c8d57eb tested via extracted JavaScript functions and mocked setters/auth client: 4/4 identity tests (guest selection, same identity, switch, logout) and 5/5 handler tests (forced maintenance login, invalid name, existing-member guard, logout error, local logout success). These are isolated function tests, not a JSX compile or browser integration test. Local Node available, but GitHub DNS inaccessible, no repository checkout/dependencies; full Vite build and browser testing remain unverified. Existing GitHub source changes batched per owner deployment decision. No preview attempt. 3.1 source implementation verification within tested scope; keep acceptance pending (5.1/5.8/5.11 plus Auth/SMTP gate). Next 3.2 customer booking experience source review after implementation exit, with full build and browser account regression mandatory at consolidated milestone. No production promotion.

### 3.2 customer booking experience — calendar correctness
Inspected live berry_validate_booking overloads and current court inventory (one Court 1, active, 10:00–17:00 Philippine time; no configured closures at inspection). Existing backend one-to-three distinct hours, past-date rejection, schedule/closure overlap and advance limit unchanged. Found frontend date-switch selection retention, stale request overwrites, fail-open availability on fetch error, browser-local time cutoff, incomplete closure range/overlap handling, and unordered first-court query. Implemented commit 848bb66 (App.jsx blob 06ad46f7925fb2af493fd3fe85a068c00aa6d5a5): date-scoped availability snapshot with request and session guards; both availability and closures must succeed; reset selections when date changes; reject unavailable/out-of-hours/expired slots; prune invalid selections when refreshed; use explicit +08:00 slot start; match court-specific/global, multi-day, weekly and minute-overlap closures to backend rules; select Court 1 by name; block checkout when selection invalid. Source tests executed on exact fetched JS: 12/12 date/time, closure and async request tests, plus 6/6 selection/date-change handler tests (three nonconsecutive slots, fourth rejected, deselect, blocked hours, date reset, past-date and in-flight guards grouped into six assertions). 18/18 isolated tests passed; no actual browser, full JSX build or live closure fixture exercised. No backend mutation, no payment, no deployment. 3.2 implementation corrections verified within tested scope, full acceptance pending. Next 3.3 checkout/payment experience source review (manual GCash, balance, actual server hold and payment proof workflow), retain Phase 5 consolidated regression. 3.1 acceptance gates unchanged.
