-- EMERGENCY ONLY: removes integrity protection. Requires explicit approval.
-- Never run automatically. Verify affected workflows and reapply original migration after correction.
begin;
set local lock_timeout='5s';
alter table public.users drop constraint berry_valid_users_balance;
alter table public.bookings drop constraint berry_valid_bookings_total_amount;
alter table public.booking_slots drop constraint berry_valid_booking_slots_price;
alter table public.berry_manual_payments drop constraint berry_valid_berry_manual_payments_amount;
alter table public.berry_manual_payments drop constraint berry_valid_berry_manual_payments_processing_fee;
alter table public.balance_transactions drop constraint berry_valid_balance_transactions_amount;
commit;
