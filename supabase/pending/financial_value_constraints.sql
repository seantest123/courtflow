alter table public.users add constraint berry_valid_users_balance check (balance::text not in ('NaN','Infinity','-Infinity') and balance>=0);
alter table public.bookings add constraint berry_valid_bookings_total_amount check (total_amount::text not in ('NaN','Infinity','-Infinity') and total_amount>=0);
alter table public.booking_slots add constraint berry_valid_booking_slots_price check (price::text not in ('NaN','Infinity','-Infinity') and price>=0);
alter table public.berry_manual_payments add constraint berry_valid_berry_manual_payments_amount check (amount::text not in ('NaN','Infinity','-Infinity'));
alter table public.berry_manual_payments add constraint berry_valid_berry_manual_payments_processing_fee check (processing_fee::text not in ('NaN','Infinity','-Infinity'));
alter table public.balance_transactions add constraint berry_valid_balance_transactions_amount check (amount::text not in ('NaN','Infinity','-Infinity'));
-- Rollback (if required):
-- alter table public.users drop constraint berry_valid_users_balance;
-- alter table public.bookings drop constraint berry_valid_bookings_total_amount;
-- alter table public.booking_slots drop constraint berry_valid_booking_slots_price;
-- alter table public.berry_manual_payments drop constraint berry_valid_berry_manual_payments_amount;
-- alter table public.berry_manual_payments drop constraint berry_valid_berry_manual_payments_processing_fee;
-- alter table public.balance_transactions drop constraint berry_valid_balance_transactions_amount;
