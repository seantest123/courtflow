# Task 6.8 — Pre-turnover cleanup inventory (2026-12-16)

Status: read-only inventory; NOT deletion authorization or a row-level deletion manifest.
Preserve all 10 Auth identities, 10 corresponding public profiles, existing administrator role, two avatar objects, verification records, legitimate preferences and approved configuration. Two new client admin accounts are Phase 7 deliverables. Admin View active; no pending manual payments or active holds.

## Exact baseline counts
| Table | Count | Disposition |
|---|---:|---|
| bookings | 19 | 2 test_void explicit markers; remaining 17 paid records require classification; 7 linked legacy completed test-mode intents are candidates, not necessarily disjoint from other categories |
| booking_slots | 26 | dependent on approved booking IDs |
| berry_manual_payments | 14 | classify every record and actual funds; 3 receipt references |
| pending_payments | 10 | 8 test_mode=true (7 completed, 1 cancelled); 2 pending false-mode PHP306 each, previously operator described simulated, provider reconciliation still required |
| berry_reservation_holds | 34 | classify linked intent/group; no active holds |
| balance_transactions | 18 | reconcile per-user ledger and remove only approved test entries with matching balance adjustment |
| berry_booking_email_events | 6 | classify by booking/slot, remove only approved test events |
| berry_manual_confirmation_queue | 0 | preserve schema |
| berry_reservation_requests | 0 | preserve schema |
| berry_booking_paddle_rentals | 0 | preserve schema |
| berry_feedback | 14 | classify messages |
| berry_feedback_replies | 8 | dependent on feedback, preserve any genuine replies |
| berry_feedback_upload_limits | 1 | review test-only transient row |
| berry_events | 1 | confirm whether approved content or test |
| closures | 0 | retain schedule settings |
| berry_paddles | 1 | preserve approved catalog unless explicitly identified test-only |
| berry_customer_restrictions | 1 | confirm restriction is test, never clear genuine restriction |
| berry_customer_admin_audit | 21 | preserve audit evidence; classify test entries, archive securely if removal approved |
| berry_email_verifications | 3 | preserve verification records and Auth |
| berry_notification_preferences | 0 | preserve preferences |
| berry_paddle_launch_subscriptions | 1 | confirm subscriber consent/test status |
| berry_paddle_launch_campaign | 0 | preserve schema |
| berry_paddle_launch_delivery | 0 | preserve schema |
| berry_admin_view_test_accounts | 1 | retain until controlled release; remove test allowlist entries only with approval |
| berry_legacy_payment_event_review | 0 | preserve schema |
| berry_payment_channels | 3 | preserve configuration |
| berry_booking_settings | 1 | preserve configuration |
| berry_paddle_rental_settings | 1 | preserve configuration |
| courts | 1 | preserve court, rate, hours and maintenance state |
| users | 10 | retain every account |

## Financial baseline (recorded amounts, not verified funds)
Paid bookings: balance 6/PHP2100, cash 4/PHP2100, GCash 3/PHP927, QRPh 4/PHP1530; manual test_void 2/PHP1218. Do not sum these as cash revenue; balance spending/conversion may double-count actual funds. Legacy test-marked completed intents total PHP2457; one cancelled PHP306; two unmarked pending PHP612 combined. One profile has a nonzero balance, aggregate PHP1006. Ledger aggregate: admin_credit +1310 (3), admin_deduct -310 (2), booking_payment -2100 (6), conversion +2106 (7) = PHP1006. Aggregate agrees with stored balance, not proof of per-user validity or test-only status. Never zero legitimate balance or delete unresolved provider events.

## Storage
avatars 2 (retain); berry-payment-qr 2 (retain unless explicitly confirmed obsolete test object not referenced); berry-payment-receipts 3 (all three referenced, no missing objects); berry-feedback-images 1; berry-event-posters 1. Identify exact approved test paths locally, without placing receipt contents, personal data, raw identifiers or credentials in GitHub. Use Storage API for byte deletion after database transaction and verified backup; never delete storage.objects rows directly.

## Dependency-aware execution design
1. Finish pending QA and frontend release; verify no real/unresolved transfers, no active reservations or sending/uncertain work; keep Admin View.
2. Fresh encrypted DB + storage backup, secondary copy, isolated recovery evidence or separately accepted recovery limitation; verify before approving destruction.
3. Review exact IDs and storage paths in secure local manifest, not Git. Match bookings, slots, manual payments, provider intents, holds, ledger entries, event queue and feedback child records; inspect triggers and application-derived revenue/balance behavior. Identify genuine or uncertain rows to retain.
4. In rollback-only rehearsal after explicit manifest approval, compare exact expected row counts; delete dependent email queue/events, rental records, linked holds before provider intents, requests/manual payments/pending payments before bookings, slots before bookings, replies before feedback, events before linked closures, only if approved; check unmodeled references as well. Reconcile each user's test-only balance ledger and update stored balance atomically; verify unchanged identities/roles/settings/legitimate records and no orphan references. No blanket TRUNCATE or cascading deletion of profiles.
5. Obtain explicit final deletion approval, repeat quiet preflight and apply exact reviewed transaction. Delete only approved storage objects using storage API after DB commit, verify both inventories. Archive audit evidence and no further test-data creation before handover unless documented and cleaned.

Blockers: remaining frontend deployment quota, genuine recipient/first-payment and email gates, fresh backup/recovery, exact test-only classification including PHP1006 balance and two legacy non-test-flagged pending intents, final cleanup authorization. No deletion or financial changes performed.


### 2026-12-16 — 6.8 classification and 6.9 approval preflight
Operator requested continuation and queried cleanup delay. Clarified sequence: avoid repeated cleanup after final tests; do not defer confirmed test cleanup beyond final approval. Read-only booking lineage confirms nine distinct explicit test candidates (seven paid bookings linked to legacy test-mode intents: three GCash and four QRPh, plus two manual test_void bookings linked to manual payment records). Remaining ten paid bookings are six balance and four cash, with no direct legacy test marker or manual linkage; require operator confirmation of test-only status and ledger provenance. Per-user reconciliation across all ten profiles: zero ledger mismatches; stored and calculated totals both PHP1006, one nonzero profile. This establishes consistency, not test-only classification. Trigger inventory: no DELETE triggers on inspected cleanup tables; UPDATE triggers on manual payments and slots can enqueue emails, user financial field guard on INSERT/UPDATE; preserve safeguards and account verification. Quiet state confirmed Admin View, PHP300, zero pending payments/holds. No deletion, balance change or new test data. 6.9 preflight is NOT final approval: exact frontend SHA daa1eb2088c2bfad95ab349ca9977b8f0235afdd release remains quota-blocked; do not retry within known limit or alter billing. Remaining applicable gates: final browser/recipient/email evidence or explicit agreed monitored acceptance, encrypted fresh backup and recovery limitation review, secure row-level cleanup manifest and rollback-only rehearsal, explicit cleanup authorization, production acceptance/reopening approval. Next operator confirmation that all six balance bookings, four cash bookings and PHP1006 remaining balance are entirely test activity with no genuine funds; separately classify event, feedback, subscription/restriction/audit and legacy provider records without exposing PII. Retain approved catalog, profiles, QR/settings and verification. Do not require new real-money test just to create cleanup data. Two client admin accounts and provider ownership remain Phase 7. No production changes.


### 2026-12-16 — operator confirms financial data is entirely test
Operator answered yes, all existing bookings, walk-ins and balances are test data, no actual customer funds. Record scope: 19 bookings, 26 slots, 14 manual records, 18 ledger entries, PHP1006 test balance, 34 historical holds (9 linked to test-mode legacy intents, 25 manual/unlinked; none linked to unresolved legacy), 6 booking email events, 8 explicitly test-flagged legacy intents. All zero active holds/pending manual. Two false-flagged legacy pending intents previously described as simulations remain excluded pending provider reconciliation (PHP612); no linked bookings/holds. Nonfinancial feedback, event, catalog, restriction, subscription and audit records not implied by this answer; preserve until classified. Staged guarded rollback-only rehearsal staged/6.8-financial-cleanup-rehearsal.sql, checks exact candidate ID-set digests (no raw IDs), quiet state, per-user balance baseline, profile/auth attributes and retained legacy IDs. NOT executed or authorized for deletion. Fresh backup needed (schema changed after previous dump), protected second copy and explicit acceptance of restore limitation; obtain approval for rollback rehearsal then final manifest execution separately. No data deleted, no balance changes, no new test records. Retain all ten accounts and production settings; no release before applicable verification. Next fresh backup and controlled rehearsal; exact frontend placeholder deployment remains quota-blocked and can be verified without creating a new paid transaction. 


### 2026-12-16 — Financial test cleanup EXECUTED and verified
Operator explicitly confirmed all financial data tests, requested removal of PayMongo test records including two historically unflagged pending simulations, waived fresh backup, and authorized proceeding. Existing earlier readable pg_dump/storage baseline retained as recovery plan; no fresh backup or full isolated restore, recovery point older than current schema/data. Provider-side transactions were not independently reconciled or altered; local records only, PayMongo integration remains deferred. Rehearsal revised commit 803bcc4e3c2c2a03e990fa723dd6ad664150a78e blob 51a18277bc64a56eb104c1e0c1ed331a8f80a346, guard checks exact candidate ID-set digests, quiet Admin View, expected counts, per-user ledger, profile attributes except test balance and auth IDs. Rollback-only test passed (10 profiles, zero remaining legacy rows inside rehearsal), readback confirmed restored 19 bookings, 10 legacy intents and PHP1006 balance. Exact tested transaction with COMMIT archived staged/6.8-financial-cleanup-approved.sql commit 3e03cbd7389824f7bf2cac644dd53eedbada8373 and executed on shared DB after quiet preflight; result passed all invariants. Independent postcommit readback: zero bookings, slots, manual payments, all 10 legacy pending_payments removed, zero holds, balance ledger entries, booking email events, aggregate balances PHP0. 10 profiles, 10 auth identities, 1 admin, no orphan profiles, 3 email verification records, 3 payment channels, court maintenance_booking/PHP300/rate editor true retained. No schema/functions/roles modified, no real payment or email sent. Receipt Storage bytes still 3; no Storage delete API available through connected Supabase tools, do not delete storage.objects via SQL. Next use dashboard Storage > berry-payment-receipts to remove only the three confirmed test receipt objects after operator verifies no new receipt uploads; retain avatars, QR and production assets. Nonfinancial feedback/replies, event, restrictions, audit notes, subscription, allowlist and catalog are not classified by financial confirmation; review separately. Keep 6.8 in progress until these verified and no new tests; do not claim whole turnover complete. Frontend placeholder remains Vercel quota-blocked; no new deployment or reopening. Two client admin accounts remain Phase 7.


### 2026-12-16 — remaining nonfinancial cleanup classification
Readback confirms financial cleanup remains intact: bookings, slots, manual payments, legacy intents, balances all zero; ten Auth and ten profile accounts, Admin View and PHP300 unchanged. Three receipt files still in berry-payment-receipts. Read-only text marker counts, no PII or message contents retrieved: 13/14 feedback messages contain test/testing/sample/dummy/demo word (one attachment among problem feedback), eight replies; one draft open_play event with test marker in title and poster; one inactive paddle with test marker in name; 12/21 admin audit reasons carry test marker (ban3, credit2, freeze3, reinstate1, suspend1, unfreeze2); one restriction row has no ban, freeze or suspension; two nonempty admin notes, one test-marker note; one paddle launch subscription unclassified. Markers are candidate evidence not definitive classification. No nonfinancial rows or storage files removed. Next operator delete only three orphaned test receipts in Storage > berry-payment-receipts (verify no new payments first); confirm scope for feedback/replies, draft event, inactive paddle, notes, subscription, audit and inactive restriction before deletion; preserve genuine records and approved content, retain allowlist until launch and verification/preferences. No repeat financial cleanup, no new deployment while quota blocked. Task 6.8 remains active.
