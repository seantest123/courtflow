-- EMERGENCY ONLY: removes integrity protection. Requires explicit approval.
-- Never run automatically. Verify affected workflows and reapply original migration after correction.
begin;
set local lock_timeout='5s';
alter table public.bookings drop constraint berry_booking_payment_status;
alter table public.booking_slots drop constraint berry_booking_slot_status;
alter table public.balance_transactions drop constraint berry_balance_transaction_type;
commit;
