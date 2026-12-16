-- 6.8 Financial cleanup: explicitly authorized by operator after test-only confirmation and fresh-backup waiver.
-- Operator confirmed all existing bookings, walk-ins and balances are tests on 2026-12-16.
-- Operator explicitly authorized cleanup, including all ten historical PayMongo test records, and waived fresh backup; prior readable backup remains recovery baseline.
-- Both unflagged historical intents confirmed test by operator; provider-side status not independently verified. Local database only.
-- Exact tested rehearsal with COMMIT; single-use guarded data operation.
BEGIN;
SET LOCAL lock_timeout='3s';
LOCK TABLE public.courts,public.users,public.bookings,public.booking_slots,
  public.berry_manual_payments,public.pending_payments,public.berry_reservation_holds,
  public.balance_transactions,public.berry_booking_email_events,
  public.berry_manual_confirmation_queue,public.berry_reservation_requests,
  public.berry_booking_paddle_rentals IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
DECLARE n integer;
BEGIN
 IF (SELECT count(*) FROM public.courts)<>1
 OR NOT EXISTS(SELECT 1 FROM public.courts WHERE status='maintenance_booking')
 OR EXISTS(SELECT 1 FROM public.berry_manual_payments WHERE status IN ('awaiting_payment','awaiting_verification'))
 OR EXISTS(SELECT 1 FROM public.berry_reservation_holds WHERE state='payment_pending' OR (state='held' AND (expires_at>now() OR intent_id IS NOT NULL)))
 OR EXISTS(SELECT 1 FROM public.berry_manual_confirmation_queue)
 OR EXISTS(SELECT 1 FROM public.berry_reservation_requests)
 OR EXISTS(SELECT 1 FROM public.berry_booking_paddle_rentals)
 OR EXISTS(SELECT 1 FROM public.berry_booking_email_events WHERE status<>'accepted')
 OR EXISTS(SELECT 1 FROM public.pending_payments WHERE berry_test_mode IS DISTINCT FROM true AND berry_booking_id IS NOT NULL)
 OR EXISTS(SELECT 1 FROM public.berry_reservation_holds h JOIN public.pending_payments p ON p.intent_id=h.intent_id WHERE p.berry_test_mode IS DISTINCT FROM true)
 THEN RAISE EXCEPTION 'Quiet-state or dependency gate failed'; END IF;
 WITH actual AS (
 SELECT 'bookings' t,count(*) n,md5(string_agg(id::text,',' ORDER BY id::text)) digest FROM public.bookings UNION ALL
 SELECT 'booking_slots',count(*),md5(string_agg(id::text,',' ORDER BY id::text)) FROM public.booking_slots UNION ALL
 SELECT 'berry_manual_payments',count(*),md5(string_agg(id::text,',' ORDER BY id::text)) FROM public.berry_manual_payments UNION ALL
 SELECT 'pending_payments',count(*),md5(string_agg(id::text,',' ORDER BY id::text)) FROM public.pending_payments UNION ALL
 SELECT 'balance_transactions',count(*),md5(string_agg(id::text,',' ORDER BY id::text)) FROM public.balance_transactions UNION ALL
 SELECT 'berry_reservation_holds',count(*),md5(string_agg(id::text,',' ORDER BY id::text)) FROM public.berry_reservation_holds UNION ALL
 SELECT 'berry_booking_email_events',count(*),md5(string_agg(id::text,',' ORDER BY id::text)) FROM public.berry_booking_email_events
 ), expected(t,n,digest) AS (VALUES
 ('bookings',19,'00f863c98469c8c439f6efed0d3b62f5'),
 ('booking_slots',26,'5dcec65fccf8fffe832a1455967551bf'),
 ('berry_manual_payments',14,'dd9cfb8e275289539df2caa67af798f0'),
 ('pending_payments',10,'84f2547ce409bbf0f2259811e1e97741'),
 ('balance_transactions',18,'7c5aadd15f7bb55bba6c394cdea9ab41'),
 ('berry_reservation_holds',34,'52546d0fc7078b34b277e9a17600c8cf'),
 ('berry_booking_email_events',6,'4b95d5ec523162589c08732e34a98962')
 ) SELECT count(*) INTO n FROM actual a JOIN expected e USING(t) WHERE a.n=e.n AND a.digest=e.digest;
 IF n<>7 THEN RAISE EXCEPTION 'Candidate identity set changed; reclassify'; END IF;
 IF (SELECT count(*) FROM public.users)<>10 OR (SELECT count(*) FROM auth.users)<>10
 OR (SELECT count(*) FROM public.users WHERE is_admin)<>1
 OR (SELECT coalesce(sum(balance),0) FROM public.users)<>1006
 OR (SELECT count(*) FROM public.pending_payments WHERE berry_test_mode IS DISTINCT FROM true)<>2
 OR EXISTS(SELECT 1 FROM public.users u WHERE u.balance IS DISTINCT FROM coalesce((SELECT sum(amount) FROM public.balance_transactions b WHERE b.user_id=u.id),0))
 THEN RAISE EXCEPTION 'Account or balance baseline changed'; END IF;
END $guard$;
-- Preserve all profile attributes except the explicitly confirmed test balance.
CREATE TEMP TABLE cleanup_profile_baseline ON COMMIT DROP AS SELECT id,to_jsonb(u)-'balance' AS attributes FROM public.users u;
CREATE TEMP TABLE cleanup_auth_baseline ON COMMIT DROP AS SELECT id FROM auth.users;
DELETE FROM public.berry_booking_email_events;
DELETE FROM public.berry_reservation_holds;
DELETE FROM public.berry_manual_payments;
DELETE FROM public.pending_payments;
DELETE FROM public.booking_slots;
DELETE FROM public.bookings;
DELETE FROM public.balance_transactions;
UPDATE public.users SET balance=0 WHERE balance<>0;
DO $verify$
BEGIN
 IF EXISTS(SELECT 1 FROM public.bookings) OR EXISTS(SELECT 1 FROM public.booking_slots)
 OR EXISTS(SELECT 1 FROM public.berry_manual_payments) OR EXISTS(SELECT 1 FROM public.berry_reservation_holds)
 OR EXISTS(SELECT 1 FROM public.balance_transactions) OR EXISTS(SELECT 1 FROM public.berry_booking_email_events)
 OR EXISTS(SELECT 1 FROM public.pending_payments)
 OR EXISTS(SELECT 1 FROM public.users WHERE balance<>0)
 OR EXISTS(SELECT 1 FROM cleanup_profile_baseline b FULL JOIN public.users u ON u.id=b.id WHERE b.id IS NULL OR u.id IS NULL OR b.attributes IS DISTINCT FROM to_jsonb(u)-'balance')
 OR EXISTS(SELECT 1 FROM cleanup_auth_baseline b FULL JOIN auth.users u ON u.id=b.id WHERE b.id IS NULL OR u.id IS NULL)
 THEN RAISE EXCEPTION 'Cleanup rehearsal invariant failed'; END IF;
END $verify$;
SELECT 'Financial cleanup invariants passed; committing' result,
 (SELECT count(*) FROM public.users) preserved_profiles,
 (SELECT count(*) FROM public.pending_payments) remaining_legacy_records;
COMMIT;
-- Receipt bytes, feedback, content, restrictions, subscriptions and audit data
-- intentionally excluded; classify and approve separately.
