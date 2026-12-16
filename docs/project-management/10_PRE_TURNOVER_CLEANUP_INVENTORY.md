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
