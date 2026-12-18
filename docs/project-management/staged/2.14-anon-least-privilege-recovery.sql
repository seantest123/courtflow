-- Exact inverse of the staged anonymous table privilege revocation, based on live grant inventory.
-- Recovery only: do not execute unless rollback is authorized.
BEGIN;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.users,public.bookings,public.pending_payments,public.balance_transactions TO anon;
GRANT SELECT ON public.berry_booking_paddle_rentals TO anon;
GRANT INSERT,UPDATE,DELETE ON public.booking_slots,public.courts,public.closures,public.berry_paddles,public.berry_paddle_rental_settings TO anon;
COMMIT;
