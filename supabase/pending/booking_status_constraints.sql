alter table public.bookings add constraint berry_booking_payment_status check(payment_status in ('paid','test_void'));
alter table public.booking_slots add constraint berry_booking_slot_status check(status in ('booked','cancelled','converted'));
alter table public.balance_transactions add constraint berry_balance_transaction_type check(type in ('conversion','admin_credit','admin_deduct','booking_payment'));
-- Rollback: drop the three named constraints from their respective tables.
