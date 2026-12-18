-- MANUAL EMERGENCY ONLY. Requires explicit approval. Removes safeguards.
-- Dry run in isolated database first. Never run as a normal migration.
begin;
set local lock_timeout='5s';
alter table public.bookings drop constraint berry_booking_payment_status;
alter table public.booking_slots drop constraint berry_booking_slot_status;
alter table public.balance_transactions drop constraint berry_balance_transaction_type;
commit;
