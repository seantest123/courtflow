-- Staged least-privilege hardening. Preserve public calendar reads until compatible frontend release.
BEGIN;
REVOKE SELECT,INSERT,UPDATE,DELETE ON public.users,public.bookings,public.pending_payments,public.balance_transactions,public.berry_booking_paddle_rentals FROM anon;
REVOKE INSERT,UPDATE,DELETE ON public.booking_slots,public.courts,public.closures,public.berry_paddles,public.berry_paddle_rental_settings FROM anon;
COMMIT;
