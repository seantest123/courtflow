begin;
set local lock_timeout='5s';
grant truncate,trigger,references on public.balance_transactions,public.berry_booking_paddle_rentals,public.berry_paddle_rental_settings,public.berry_paddles,public.closures,public.courts,public.pending_payments to anon,authenticated;
grant references on public.booking_slots,public.bookings,public.users to anon,authenticated;
commit;
