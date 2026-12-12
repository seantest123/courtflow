# Master Development Roadmap v2.0
Approved sequential execution. Existing work receives credit after evidence review. Status: Not started, In progress, Blocked, Awaiting verification, Completed, Deferred. Phase 1 completed; Phase 2 implementation exit accepted with mandatory QA/release gates; task 3.8 implementation reviewed, critical notes privacy cutover pending, 3.9 next. Task-specific acceptance criteria must be established before execution; phase gates below are mandatory.

## Phase 1 — Business requirements and scope
Phase gate: Fixed agreed delivery scope.

| ID | Task | Status |
|---|---|---|
| 1.1 | Confirm business objectives | Completed |
| 1.2 | Define customer capabilities | Completed |
| 1.3 | Define administrator capabilities | Completed |
| 1.4 | Finalize booking and cancellation policies | Completed |
| 1.5 | Finalize payment and account balance policies | Completed |
| 1.6 | Confirm turnover deliverables | Completed |
| 1.7 | Establish feature freeze and future development backlog | Completed |

## Phase 2 — Backend and business logic
Phase gate: Required rules enforced server-side.

| ID | Task | Status |
|---|---|---|
| 2.1 | Database structure and data integrity | Awaiting verification |
| 2.2 | Customer authentication and account security | Awaiting verification |
| 2.3 | Administrator authentication and authorization | Awaiting verification |
| 2.4 | Court availability and booking engine | Awaiting verification |
| 2.5 | Booking conflict and double-booking prevention | Awaiting verification |
| 2.6 | Pricing and operating hours logic | Awaiting verification |
| 2.7 | Semi-automated GCash payment verification and admin booking confirmation | Awaiting verification |
| 2.8 | Account balance and transaction integrity | Awaiting verification |
| 2.9 | Rescheduling and cancellation rules | Awaiting verification |
| 2.10 | Customer restrictions and account management | Completed |
| 2.11 | Maintenance modes and Admin View authorization | Awaiting verification |
| 2.12 | Email automation and scheduled jobs | Awaiting verification |
| 2.13 | Paddle Rentals subscription and notification backend | Awaiting verification |
| 2.14 | Backend security and error handling | Awaiting verification |

## Phase 3 — Functional implementation
Phase gate: Agreed workflows usable end to end.

| ID | Task | Status |
|---|---|---|
| 3.1 | Customer registration and account management | Awaiting verification |
| 3.2 | Customer booking experience | Awaiting verification |
| 3.3 | Checkout and payment experience | Awaiting verification |
| 3.4 | Customer booking management | Awaiting verification |
| 3.5 | Customer account balance | Awaiting verification |
| 3.6 | Admin dashboard operations | Awaiting verification |
| 3.7 | Manual and walk-in bookings | Awaiting verification |
| 3.8 | Customer management and restrictions | Awaiting verification |
| 3.9 | Court, schedule and pricing management | Awaiting verification |
| 3.10 | Financial and booking records | Awaiting verification |
| 3.11 | Maintenance mode controls | Awaiting verification |
| 3.12 | Admin View and test accounts | Awaiting verification |
| 3.13 | Paddle Rentals Coming Soon and subscriptions | Awaiting verification |
| 3.14 | Functional error messages and feedback | Awaiting verification |

## Phase 4 — UI/UX and visual design
Phase gate: Consistent professional Strawberry Sage design.

| ID | Task | Status |
|---|---|---|
| 4.1 | Brand identity and design system | Awaiting verification |
| 4.2 | Customer website layout | Awaiting verification |
| 4.3 | Booking and checkout design | Awaiting verification |
| 4.4 | Customer account interface | Awaiting verification |
| 4.5 | Admin dashboard design | Awaiting verification |
| 4.6 | Buttons, forms and input consistency | Awaiting verification |
| 4.7 | Tables, dialogs and notifications | Awaiting verification |
| 4.8 | Email template design | Awaiting verification |
| 4.9 | Mobile, tablet and desktop responsiveness | Awaiting verification |
| 4.10 | Accessibility and visual consistency | Awaiting verification |

## Phase 5 — Quality assurance and testing
Phase gate: Required workflows pass; no critical or high-risk issues.

| ID | Task | Status |
|---|---|---|
| 5.1 | Customer journey testing | Awaiting verification |
| 5.2 | Administrator journey testing | Awaiting verification |
| 5.3 | Successful and failed payment testing | Awaiting verification |
| 5.4 | Booking conflict and concurrency testing | Awaiting verification |
| 5.5 | Account balance and financial testing | Awaiting verification |
| 5.6 | Email delivery and automation testing | Awaiting verification |
| 5.7 | Maintenance mode testing | Awaiting verification |
| 5.8 | Security and authorization testing | Awaiting verification |
| 5.9 | Device and browser compatibility | Awaiting verification |
| 5.10 | Performance and reliability testing | Awaiting verification |
| 5.11 | Regression testing | Awaiting verification |
| 5.12 | Client acceptance testing | Awaiting verification |

## Phase 6 — Production readiness and deployment
Phase gate: Safe live operation with explicit deployment approval.

| ID | Task | Status |
|---|---|---|
| 6.1 | Production environment configuration | Awaiting verification |
| 6.2 | Domain and SSL verification | Awaiting verification |
| 6.3 | Live manual GCash payment configuration | Awaiting verification |
| 6.4 | Production email configuration | Awaiting verification |
| 6.5 | Database backup and recovery | Awaiting verification |
| 6.6 | Credentials and access security | Awaiting verification |
| 6.7 | Monitoring and error logging | Awaiting verification |
| 6.8 | Temporary testing resource cleanup | Awaiting verification |
| 6.9 | Production deployment approval | Awaiting verification |
| 6.10 | Post-deployment verification | Awaiting verification |

## Phase 7 — Client turnover
Phase gate: Client can operate independently and understands support scope.

| ID | Task | Status |
|---|---|---|
| 7.1 | Client account and ownership verification | Awaiting verification |
| 7.2 | Administrator operating manual | Awaiting verification |
| 7.3 | Technical documentation | Awaiting verification |
| 7.4 | Client training and demonstration | Awaiting verification |
| 7.5 | Maintenance and support responsibilities | Awaiting verification |
| 7.6 | Final deliverables checklist | Awaiting verification |
| 7.7 | Formal acceptance and turnover | Awaiting verification |


### 2026-12-12 — Booking privacy deployment dependency
Main App.jsx lines 712 and 2224 query booking_slots directly for availability; development uses berry_calendar_availability. User approved deferring activation until compatible production frontend is deployed. Migration 1bdb4aeaac3f5d530225f2a9fdc71263acaf4403 remains unapplied. Mandatory phase 6 deployment gate: verify compatible frontend, apply policy, verify public availability, customer own-only and admin access, rescheduling and walk-ins; record results before turnover. Task 2.1 continues with Issue 2 financial integrity constraints; Issue 1 remains open pending deployment. No production changes.


### 2026-12-12 — Pricing dependency (2.6 / 3.9)
Verified both berry_validate_booking overloads calculate base as 300 times selected hours; both berry_pay_balance overloads persist 300 per slot. No dedicated hourly rate column found in public catalog. Historical rationale and other payment paths unverified. Owner confirms admin-configurable hourly pricing is core scope. Acceptance: authorized admin rate changes, server-authoritative consistent GCash/balance/walk-in pricing, historical confirmed amounts preserved, accurate revenue records, unauthorized edits blocked. Audit existing controls and all consumers in 2.6; admin UX in 3.9. No pricing changes now; active task remains 2.1 Issue 2 financial constraints.


### 2026-12-12 — Task 2.1 Issue 2 financial constraints
User approved shared database activation. Migration financial_value_constraints from commit b1b7ba8d99fd5dd5cb35dd8ade08ed2ea75a7276 applied successfully; all six CHECK constraints verified validated. Rollback-only tests rejected invalid values and accepted unchanged valid values. Existing manual amount/fee checks retained; signed ledger amounts preserved. No frontend deployment or pricing change. Full workflow testing remains for 2.7/2.8 and phase 5. User clarified original PHP300 was their chosen standard hourly rate; investigate configurable replacement in 2.6. Issue 2 constraint remediation complete; next Issue 3 overlapping booking protection. Issue 1 remains deferred to phase 6 compatibility gate.


### 2026-12-12 — Task 2.1 Issue 3 remediation
User approved activation with full concurrency verification deferred to mandatory tasks 2.5 and 5.4. Preflight found zero invalid slots, invalid holds or active conflicts. Migration hourly_booking_and_reciprocal_hold_guard applied successfully from commits 32274e6fa04b08813140db2479bc3a49daaccb42 and 4f0f49ac6877b9a6527f64fa877b124b0c256fa1. Both hourly constraints validated; both reciprocal triggers enabled. No frontend deployment. Prior rollback tests passed; full concurrent and end-to-end balance/reschedule verification remain outstanding. Issue 3 remediation applied; next Issue 4 status constraints audit. Issue 1 production compatibility gate unchanged.


### 2026-12-12 — Task 2.1 Issue 4 status integrity
User approved activation. Inspected existing records, database functions, development frontend and relevant deployed legacy payment functions. Rollback tests validated existing records and rejected invalid values in bookings, booking_slots and balance_transactions. Migration booking_status_constraints from commit 76e3697b1d23a4849d5b25ca357737bb804fc4f7 applied successfully; all three constraints validated. Existing manual payment and hold constraints retained. No frontend deployment or payment activation. Status transition and end-to-end workflow verification remain in later roadmap tasks. Issue 4 remediation complete; next Issue 5 anonymous database permissions.


### 2026-12-12 — Task 2.1 Issue 5
User approved narrow shared database migration restrict_table_administrative_privileges; applied successfully. Rollback-only pretest showed zero ordinary CRUD privilege changes for anon/authenticated/service_role across 28 public tables. Postcheck zero effective TRUNCATE/TRIGGER/REFERENCES table privileges for anon/authenticated; anonymous courts, closures, booking_slots and settings reads succeeded. SQL and reversal committed under supabase/pending and supabase/recovery. Preserve legacy booking reads; broader anonymous CRUD review remains pending, full workflow QA pending. Next: finish 2.1 foreign key and migration baseline audit, then 2.2. No frontend deployment or data deletion.


### 2026-12-12 — Task 2.1 audit exit
Verified 33 validated foreign keys, 38 recorded migrations (including four recent corrections), zero orphan profiles, bookings without slots, invalid balances, confirmed manual payments without booking IDs, and overlapping booked intervals. No additional schema changes justified by these checks. Audit implementation exit accepted with outstanding gates: booking privacy activation at compatible production deployment, broader anonymous CRUD/security review in 2.14, full concurrency 2.5/5.4, workflow QA and backup/restore 6.5. Migration history is an inventory, not a reproducible clean restore baseline. Missing auth FK on public.users deferred to account lifecycle review 2.2; no current orphans. Next active task 2.2 customer authentication and account security. Do not mark deferred gates complete.


### 2026-12-12 — Task 2.2 SMTP deferral
Dashboard screenshots confirm custom Auth SMTP disabled, mandatory email confirmation and anonymous sign-ins disabled, secure email change enabled, minimum password length 6, secure password change disabled, production reset redirect configured. Signup toggle and fourth redirect not verified. Owner approved deferring Auth SMTP and recovery testing because client Gmail access unavailable. Mandatory completion gate before turnover (2.2 outstanding, 5.8/6.4 verification); preserve existing Edge Function SMTP. No settings changed. Next align frontend password validation and assess secure password change compatibility before shared Auth settings changes.


### 2026-12-12 — approved transition to Task 2.3
Owner approved deferral of remaining 2.2 browser authentication tests to Phase 5 (5.8), SMTP/recovery and backend password settings to mandatory pre-turnover gates (6.4/6.9). Task 2.2 implementation reviewed, not fully complete. Active task 2.3 administrator authentication and authorization; verify internal RPC authorization, admin session and payment approval protections. No configuration changes.


### 2026-12-12 — approved transition to 2.4
Owner approved moving remaining 2.3 browser login/logout/revocation, live endpoint and signed URL tests to mandatory Phase 5 QA (5.2/5.8). Task 2.3 backend audit passed tested scope, not fully complete. Active task 2.4 court availability and booking engine. Preserve approved booking and manual GCash rules.


### 2026-12-12 — booking overload correction activated
Owner explicitly approved shared Supabase migration booking_overload_defaults. Preflight matched five original definitions and ACLs to staged recovery and migration scripts; apply returned success. Postcheck all ten signatures have zero defaults, anon/authenticated execute denied; service_role retained for recreated signatures, shorter submit_request remains denied. Both validator signatures returned 900 for three nonconsecutive hours (explicit false on longer). Rollback-only negative tests rejected duplicate, outside-hours, invalid hour, four slots and past dates. No frontend deployment or booking data changes. Task 2.4 remains active; next verify closures, advance limit, active holds and actual booking RPC workflows, including Admin View true; recovery script retained.


### Task 2.4 — backend verification exit
Rollback test maintenance_booking status rejects ordinary validator and permits explicit trusted Admin View true, returns 300. Deployed berry-manual-checkout shared requireBookingAccess source validates admin token, admin role, confirmed customer email and allowlist before passing flag; live HTTP/browser tests remain 2.11/5.7/5.8. Task 2.4 backend scope verified; no persistent changes. Proceed to 2.5 conflict prevention; actual concurrency remains outstanding, payment settlement 2.7, pricing 2.6. Inactive automatic payment hold path not exercised; automated payments deferred by approved scope. No claim of full end-to-end completion.


### Task 2.5 exit / 2.6 entry
Owner approved retaining simultaneous booking test as mandatory 5.4 QA; existing unique indexes and reciprocal triggers verified active, zero current booked/hold conflicts. Concurrency not certified. Active task 2.6 pricing and operating hours; owner-approved customizable hourly rate, initial 300, historical amounts preserved. Audit before changes.


### Task 2.6 — approved shared database activation
Owner explicitly approved four staged database updates with rate locked. Applied migration locked_configurable_pricing_and_operating_hours successfully to uxmhsigqahdsgianqlof. Postcheck rate 300, rate_editing_enabled false, hours 10–17, three validated guards and two quoted RPCs installed. No frontend promotion or automated payment activation. Next verify legacy compatibility and deploy compatible balance endpoint after recovery preparation; frontend build/browser verification remains blocked by Vercel quota. Keep variable rate locked until production compatibility and explicit rollout approval. Task 2.6 remains open.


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

### Approved transition 2.11 → 2.12
Owner approved deferral of 2.11 remaining runtime, security, activation and browser acceptance to mandatory Phase 5.7/5.8 before turnover. Staged correction remains inactive; SQL ACL rollback test passed, behavioral tests outstanding. Active task 2.12 email automation and scheduled jobs.

### 2.11 backend activation / 2.12 security remediation
Owner requested completing 2.11 and correcting 2.12 defects. 2.11 rollback runtime tests passed approved maintenance movement, non-admin/unapproved/foreign/banned rejection, booked overlap, expired and actual upcoming under-12-hour rejection, operating hours, direct customer maintenance bypass rejection, full/login-only rejection and ordinary active path. Previously approved migration restricted_admin_view_rescheduling installed; reschedule-booking v10 ACTIVE, verify_jwt true, entrypoint/shared source exact match, live ACLs verified. Court left active. Backend implementation/verification complete within tested scope; 2.11 remains Awaiting verification for authenticated browser/HTTP workflow, exact cutoff equality and held-slot/concurrency QA. No frontend promotion. 2.12 remains In progress: staged booking email outbox, restricted worker, legacy sender retirement and cron cutover; rollback tests and 11 local mock tests passed. Activation requires explicit shared-backend approval and safe cutover; SMTP delivery remains mandatory. No advancement to 2.13 yet.

### 2026-12-12 — 2.12 secure email activation
Owner explicitly approved shared Supabase email cutover and verification. Preflight: no upcoming reminders, no pending/sending manual confirmations, one existing worker secret, two legacy pending payments dated July 2–3 with none in preceding hour; left all financial records unchanged. Applied migrations secure_booking_email_outbox and secure_booking_email_scheduler successfully. Deployed berry-send-booking-events v1 and notification-only finalize-booking v23; exact source matches staged proposals. Retired send-status-email v18, send-confirmation v25, send-reminders v19 using inert HTTP 410 stubs; source readback matched and actual unauthenticated requests returned 410 (request IDs 30607–30609). Worker without secret rejected 401 (30605); authorized empty-queue worker HTTP 200 (30612), accepted/uncertain/skipped/recordFailures all zero. New cron every minute active; old reminder cron inactive; first cron run succeeded and corresponding HTTP 200 (30611). Existing manual GCash confirmation v9 and its cron unchanged and active; reconciliation remains active and paddle launch inactive. Live ACL: authenticated queue read false, anon claim false, service update true. Post-activation rollback test passed actual authenticated rescheduling, booking price/reminder reset, event generation, duplicate no-op/claim suppression and customer queue-read denial. No test mail sent or fixture persisted; zero outbox rows afterward. Canonical GitHub sources synchronized: status 0856e10, confirmation f4ad70e, reminder d8f04e3, finalizer 7c1bd3c. Older frontend still calls retired status endpoint (harmless 410; notifications now generated from database); remove obsolete requests during functional cleanup. No production frontend promotion. Two identified email defects remediated at implementation and tested scope; independent concurrency, controlled actual SMTP/inbox delivery, failure recovery monitoring and browser integration remain mandatory. 2.12 awaiting verification, not fully complete; next controlled approved test-account delivery. 2.11 browser acceptance still outstanding. No 2.13 advancement yet.

### Backend verification progress — email and existing Paddle Rentals
2.12 live scheduler now 8/8 successful; no outbox rows. SMTP diagnostic endpoint is intentionally retired (v10), and approved non-admin test account has zero eligible upcoming paid slots; controlled real delivery still outstanding. No test mail sent or booking created. While frontend deployments deferred, inspected existing 2.13 implementation and ran rollback-only tests: unverified subscription denied, verified own subscription succeeds, duplicate rejected, foreign insert/read/delete denied, own unsubscribe succeeds, non-admin launch denied, admin premature launch denied; temporary test-only enabled flags allowed admin launch queue, excluded approved test account, rejected second launch. All rolled back; final public_enabled=false, booking_addon_enabled=false, campaign/delivery counts zero, launch cron inactive. Worker v9 source validates secret, explicit enable flag, campaign/readiness, atomic conditional claim, live subscription/verification and test-account exclusion, no automatic repeat after attempted SMTP. No live launch or feature expansion. 2.13 existing backend verified within this database scope; full browser/SMTP acceptance pending. 2.12 remains awaiting actual delivery; no formal phase advancement. Next combine controlled email delivery and 2.11 browser acceptance with next permitted preview milestone; obtain confirmation of a controlled inbox before sending a test email. No production changes.

### Approved 2.12 QA deferral / 2.14 active
Owner approved moving actual SMTP delivery and independent email concurrency verification to mandatory Phase 5.6 and 5.4/5.8, not waiving them. Existing 2.13 subscription backend rollback tests credited; browser and launch delivery remain deferred QA, actual rentals and launch inactive. Active 2.14 backend security and error handling, last Phase 2 task. Initial audit: all 29 public ordinary tables have RLS enabled; security advisor reports 8 intentional no-policy tables, pg_net extension placement warning, 1 intentional anonymous calendar definer, 16 authenticated definer warnings requiring function-by-function review, leaked-password protection disabled (Auth preturnover gate). Anonymous private table query failed permission denied is_admin, not a data disclosure; excess anonymous table-level grants remain defense-in-depth issue. Profile protected fields trigger inspected and retains restrictions. Calendar RPC returns only start_time/is_mine. Staged 2.14-anon-least-privilege.sql removes unnecessary anonymous private table reads/writes and public-table writes; rollback test passed, retaining public courts, closures, legacy booking slots, paddle catalog/settings and calendar RPC. Not applied. Next: review exact ACL recovery, compatibility and sensitive RPC authorization/legacy Edge endpoints before shared migration approval. No production change. Booking-slot privacy gate remains at compatible production release. Do not claim Phase 2 completed.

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

### 3.3 checkout and payment experience — implementation review
Live settings verified manual_approval, manual_payment_minutes=15, GCash only enabled, fee none; Maya and bank transfer disabled. Read deployed berry-manual-checkout v15 and current quoted RPC: server validates one-to-three hours, current price, enabled channel, restrictions, hold conflict and caps deadline at earliest slot start; details ownership, expiry and signed QR TTL enforced. Existing proof/approval authorization and duplicate safeguards credited. Corrected misleading pre-reservation selection countdown, manual payment display based on actual stored deadline (browser display approximate, server authoritative), hide instructions/disable proof and cancellation after expiration, status-aware recovery for confirmed/awaiting-verification/terminal responses, uncertain proof/cancellation requires status refresh before retry; pending-payment navigation on close; stricter submit eligibility, trimmed required fields/terms, balance availability and cent precision, duplicate action guard, returned reservation ID requirement. Committed 9fc38c9, blob 8deefcbd58f2b9179642ba892893f67c3f7eecbd. Actual extracted JS tests 10/10 passed: five quote cases (none/fixed/percentage/fractional percent/balance cents), five recovery handler cases (expired lookup, confirmed lookup, successful proof, unexpected status, uncertain cancellation). No actual checkout, transfer, proof upload or SMTP performed. Live manual payment counts unchanged: 3 cancelled, 2 confirmed, 2 expired. No backend changes or Vercel preview. Existing rate remains locked at 300; pricing policy unchanged. Existing editable checkout contact fields are not persisted by manual start RPC; evaluate display/owner expectations during consolidated functional QA rather than silently change account records. 3.3 implementation corrections tested within isolated scope; full build, signed QR refresh/expiry, real controlled proof, staff verification, balance recovery and concurrency remain mandatory QA. Next 3.4 customer booking management source review, retaining all previous acceptance gates. No production promotion.

### 3.4 customer booking management — implementation review
Read live reschedule-booking v10, convert-to-balance v21, berry_guard_reschedule, berry_convert_balance, and calendar RPC. Existing backend requires paid booking, owner identity, 12-hour cutoff, valid target hours/advance window, closure/hold protection, restrictions, and atomic proportional paid-value conversion plus ledger entry. No backend change needed for this source task; exact-boundary database/concurrency and authorized browser acceptance still mandatory. Found stale UI cutoff, reschedule date navigation beyond allowed window, missing closure checks, misleading availability while loading/failing, missing history payment-status filter and recovery after uncertain responses. Commit 68d466e, blob 7a4e430dc84e31f91a964fb5c6b45b1e3f227500: live UI clock; paid/booked eligibility rechecked before mutation and after confirmation dialog; Philippine-time target validation, closure and advance-window filtering, date-keyed availability and retries, disabled accessible slot buttons, identity-bound request, shared action lock, uncertain outcome blocks repeated actions until page reload and review; confirmed mutation distinguished from refresh failure; refresh bookings, calendar, balance and activity; expose previously unused uncompleted-payment history in pending tab; exclude test_void from customer bookings and avoid labeling unconfirmed payment as paid. Engineering choice: conservatively block actions on uncertain/rejected responses until reload rather than automatic retries. Actual exact-source JS tests 13/13 cutoff/status/target/action guards plus 5/5 mocked action handlers (success, wrong session, timeout, rejection, confirmed with refresh failure); 18/18 isolated tests passed. No real reservation moved, no balance credited, no DB mutation or deployment. Full build and browser tests, exact cutoff backend timing/concurrency and controlled email receipt outstanding. 3.4 implementation reviewed within tested scope; next 3.5 account balance source verification. All previous QA/release gates preserved.

### 3.5 customer account balance — implementation review
Read live pay-with-balance v22, berry_pay_balance_quoted and restriction/profile guard functions. Aggregate live reconciliation: 8 accounts, 9 ledger entries, zero balance/ledger mismatches and zero negative balances. Quoted balance RPC not executable by anon/authenticated; backend uses user-row lock, current price, restriction and funds validation, booking and ledger debit in one transaction. Rollback runtime tests passed: ordinary customer cannot directly increase own balance, insert ledger credits or view foreign ledger. Existing trigger guards broad authenticated profile UPDATE grant; no privilege changes. No actual funds changed. Implemented commits 12cd0e3 and 28fd23a (final App.jsx blob fbbd49f3e5f2a9859fa6b8b0cb9b6431eb15251b): authoritative profile readiness/validity and stale-response protection, focus/30s refresh, distinguish unavailable amount from real zero, ledger owner filter/latest 100 disclosure/error state/refresh, replace misleading Add Funds CTA with View wallet (top-up not implemented), show frozen status, block insufficient/frozen/unavailable balance checkout, require returned booking ID, preserve confirmed state if refresh fails, block all further checkout methods after uncertain wallet debit until page reload and review. Engineering choice: conservative reload/review gate, not automatic retry. Actual extracted JS tests: 11/11 wallet formatting and profile freshness tests on first commit; 6/6 final checkout handler mock cases (alternate method after uncertainty, unavailable, insufficient, frozen, timeout, confirmed despite refresh error). No actual financial transaction or full build/browser test. 3.5 reviewed within tested scope; next 3.6 admin dashboard operations. Existing independent concurrency, authorized browser and financial QA gates retained. No Vercel deployment.
Documentation correction: the earlier 2.12 staging note claiming 11 local mock tests passed is not independently supported by an executed test result; count only verified SQL/HTTP tests and subsequent explicitly executed source tests. Actual SMTP delivery remains pending QA.

### 3.6 administrator dashboard operations — implementation review
Reviewed OperationsHub, AdminView daily booking calendar, AdminApp authentication, and PaymentVerification against deployed berry-review-manual-payment v12. Existing server administrator authorization, verified received amount and signed receipt TTL retained. Commit 167747d: shared adminScheduleMetrics excludes test_void from displayed booking metrics, computes utilization from booked hours within open operating hours (excluding closures), preserves historical occupied hours, requires actual hold for pending-review schedule label, includes global closures, uses Philippine time, date-keys daily booking snapshot; administrator session identity and generation checks reject stale role responses, key AdminView by verified admin ID, local-scope logout with errors and duplicate action guard. Commit c3ac3af: payment review requires current pending row, matching received amount, verified funds and unexpired receipt; conservative 295-second display validity against server 300-second URL TTL; uncertain review blocks further review until successful queue refresh. Exact final App.jsx blob 37e5aea2f5900920c55f163987c8707b2e5b041d: 8/8 dashboard metric tests, 3/3 admin authorization refresh tests, 6/6 mocked payment-review handler tests passed (17 isolated cases total). No live payment approved/rejected, no admin login browser test or full build, no backend mutation or deployment. Engineering decisions: utilization represents booked/open scheduled hours, not cash receipt; local admin logout preserves separately authenticated customer session; require queue reload after uncertain review. Full admin authentication/logout, payment review, dashboard/calendar, private signed URLs and multi-device acceptance remain mandatory consolidated QA. 3.6 reviewed within tested scope; next 3.7 manual and walk-in bookings. Existing QA gates unchanged.

### 3.7 manual and walk-in bookings — implementation review
Reviewed live berry_admin_walkin_multi_quoted, legacy unquoted variant, booking validator and held-slot guard. Existing admin-only authorization, consecutive one-to-three hourly slots, date/closure/rate validation, advisory lock and atomic cash-paid booking/slot creation retained. Commit 89d3e42 (App.jsx blob 47a55841a3f6c1f73f921a069585ed31a1627be3): date/court-keyed live availability snapshot (10-second refresh), current court rate/window, held/booked/closed/elapsed hour filtering, consecutive duration options, explicit cash received acknowledgment reset when details change, quoted RPC only (removed compatibility fallback to unquoted RPC), require returned booking ID, confirmed success navigates to selected date and refreshes calendar; uncertain result blocks additional walk-in attempts until reload and review. Engineering choice: cash acknowledgment is a UI safeguard for existing cash-paid rule, not a new payment method. Actual isolated JS checks 10/10 availability/duration plus 6/6 mocked submit handler cases passed. Live rollback-only SQL test successfully created two consecutive hours as cash paid at current rate, verified two booked rows and calendar availability within transaction, rejected duplicate, and rolled back. First test query failed ambiguous local variable; corrected test passed. No actual booking/payment created, no backend mutation or deployment. Full build/browser, multi-client concurrency and authorized cash workflow acceptance remain required. Next 3.8 customer management/restrictions source review. All previous QA/release gates retained.

### 3.8 customer management and restrictions — implementation review / critical privacy gate
Read live berry_admin_customer_action/history and restriction RPC. Existing paid reservations retained; admin-only actions, required reason, row locks, nonnegative ledger adjustments and audit records preserved. Rollback SQL passed eight admin actions (reinstate, suspend, ban, reinstate, freeze, credit 1.25, deduct 1.25, unfreeze), excess deduction rejected, ordinary user credit denied, eight audit and two ledger entries checked; post-rollback zero QA audit/ledger rows and zero ledger mismatch. Commit 084dda6 (App.jsx blob 5adc7f673f81fd17f7151459d484d9619eae3188) validates reason, expiry PHT, positive cent-precision amount, overdraw, shared mutation lock, blocks adjustment when audit unavailable, distinguishes confirmed from uncertain/refresh failure, reload/review gate across modal navigation, explicit directory failure state, administrator-only notes read/save with optimistic concurrency check. 13/13 exact-source isolated JS tests passed (8 validation, 5 mocked mutation cases). No real restrictions or balance adjustments persisted.
CRITICAL PRIVACY FINDING: legacy authenticated users SELECT grants allow customers to read own users.notes despite staff-only label. Two nonempty profile notes, actual ordinary-role reproduction without viewing note contents. No evidence of historical access established. Staged 3.8-admin-notes-api.sql commit 92d4a28 and 3.8-admin-notes-cutover.sql commit 0c6e451; combined rollback test verified legacy SELECT/UPDATE notes denied, customer RPC denied, normal profile select preserved, admin RPC read/save and stale-note update rejection. Applied ONLY additive admin_only_customer_notes_api migration; live role tests verified admin allowed and ordinary customer denied, anon execute false. Existing direct notes permission remains live pending coordinated release: main admin uses direct notes select/update and would break if revoked now. Development frontend uses new RPC. No note content altered. Record as priority security release blocker; recommend narrow compatible verified release and prompt cutover with explicit production approval rather than silently exposing or breaking admin. Runbook staged/3.8-admin-notes-cutover.md. Avoid entering sensitive staff notes until permission cutover verified. No Vercel deployment or production frontend promotion. Full build, browser admin workflows, signed URLs, independent concurrency and previous QA gates remain pending. 3.8 implementation reviewed within tested scope; 3.9 court/schedule/pricing next after privacy release decision; do not claim privacy issue resolved or turnover readiness.
