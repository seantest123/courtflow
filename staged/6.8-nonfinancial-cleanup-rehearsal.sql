-- Task 6.8: operator confirmed remaining listed records test-only, except retain demo paddle.
-- Existing backup recovery baseline; no fresh backup per operator waiver.
-- No storage deletes, email sends, auth changes or changes to demo paddle.
BEGIN;
SET LOCAL lock_timeout='3s';
LOCK TABLE public.users,public.courts,public.berry_feedback,public.berry_feedback_replies,
 public.berry_events,public.berry_customer_admin_audit,public.berry_customer_restrictions,
 public.berry_paddle_launch_subscriptions,public.berry_paddles,public.berry_paddle_launch_campaign,
 public.berry_paddle_launch_delivery,public.bookings,public.berry_manual_payments,
 public.pending_payments,public.berry_reservation_holds IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
DECLARE matches integer;
BEGIN
 IF (SELECT count(*) FROM public.users)<>10 OR (SELECT count(*) FROM auth.users)<>10
 OR (SELECT count(*) FROM public.users WHERE is_admin)<>1
 OR (SELECT count(*) FROM public.courts)<>1
 OR NOT EXISTS(SELECT 1 FROM public.courts WHERE status='maintenance_booking' AND hourly_rate=300)
 OR EXISTS(SELECT 1 FROM public.bookings) OR EXISTS(SELECT 1 FROM public.berry_manual_payments)
 OR EXISTS(SELECT 1 FROM public.pending_payments) OR EXISTS(SELECT 1 FROM public.berry_reservation_holds)
 OR EXISTS(SELECT 1 FROM public.users WHERE balance<>0)
 OR (SELECT count(*) FROM public.berry_paddles)<>1
 OR EXISTS(SELECT 1 FROM public.berry_paddle_launch_campaign)
 OR EXISTS(SELECT 1 FROM public.berry_paddle_launch_delivery)
 OR EXISTS(SELECT 1 FROM public.berry_events WHERE status<>'draft' OR closure_id IS NOT NULL)
 OR EXISTS(SELECT 1 FROM public.berry_customer_restrictions WHERE banned OR balance_frozen OR suspended_until IS NOT NULL)
 OR EXISTS(SELECT 1 FROM public.berry_feedback_replies WHERE status NOT IN ('accepted','uncertain'))
 THEN RAISE EXCEPTION 'Cleanup baseline changed'; END IF;
 WITH m AS (
 SELECT 'feedback' t,id::text k FROM public.berry_feedback UNION ALL
 SELECT 'replies',id::text FROM public.berry_feedback_replies UNION ALL
 SELECT 'events',id::text FROM public.berry_events UNION ALL
 SELECT 'audit',id::text FROM public.berry_customer_admin_audit UNION ALL
 SELECT 'restrictions',user_id::text FROM public.berry_customer_restrictions UNION ALL
 SELECT 'notes',id::text FROM public.users WHERE nullif(btrim(notes),'') IS NOT NULL UNION ALL
 SELECT 'subscriptions',user_id::text FROM public.berry_paddle_launch_subscriptions
 ), actual AS (SELECT t,count(*) n,md5(string_agg(k,',' ORDER BY k)) digest FROM m GROUP BY t),
 expected(t,n,digest) AS (VALUES
 ('feedback',14,'d324420e4562050a27369ab9575020c3'),
 ('replies',8,'c506f193c14ae12aef8e33af1dc0df8e'),
 ('events',1,'5349b72c1457f9f4f324346154a10caa'),
 ('audit',21,'8163941564772194d912d59c63822ccf'),
 ('restrictions',1,'867049906de0f6c882ae109bfec0fbd5'),
 ('notes',2,'907787ed7a08b437eb4cd0b1b01028a1'),
 ('subscriptions',1,'74a6db9a4c5b691c948388d87879f0dc')
 ) SELECT count(*) INTO matches FROM actual JOIN expected USING(t,n,digest);
 IF matches<>7 THEN RAISE EXCEPTION 'Approved candidate identities changed'; END IF;
END $guard$;
CREATE TEMP TABLE clean_profiles ON COMMIT DROP AS SELECT id,to_jsonb(u)-'notes' attributes FROM public.users u;
CREATE TEMP TABLE clean_auth ON COMMIT DROP AS SELECT id FROM auth.users;
CREATE TEMP TABLE clean_paddle ON COMMIT DROP AS SELECT id,to_jsonb(p) attributes FROM public.berry_paddles p;
DELETE FROM public.berry_feedback_replies;
DELETE FROM public.berry_feedback;
DELETE FROM public.berry_events;
DELETE FROM public.berry_customer_admin_audit;
DELETE FROM public.berry_customer_restrictions;
UPDATE public.users SET notes=NULL WHERE nullif(btrim(notes),'') IS NOT NULL;
DELETE FROM public.berry_paddle_launch_subscriptions;
DO $verify$
BEGIN
 IF EXISTS(SELECT 1 FROM public.berry_feedback_replies) OR EXISTS(SELECT 1 FROM public.berry_feedback)
 OR EXISTS(SELECT 1 FROM public.berry_events) OR EXISTS(SELECT 1 FROM public.berry_customer_admin_audit)
 OR EXISTS(SELECT 1 FROM public.berry_customer_restrictions) OR EXISTS(SELECT 1 FROM public.berry_paddle_launch_subscriptions)
 OR EXISTS(SELECT 1 FROM public.users WHERE nullif(btrim(notes),'') IS NOT NULL)
 OR EXISTS(SELECT 1 FROM clean_profiles b FULL JOIN public.users u USING(id) WHERE b.id IS NULL OR u.id IS NULL OR b.attributes IS DISTINCT FROM to_jsonb(u)-'notes')
 OR EXISTS(SELECT 1 FROM clean_auth b FULL JOIN auth.users u USING(id) WHERE b.id IS NULL OR u.id IS NULL)
 OR EXISTS(SELECT 1 FROM clean_paddle b FULL JOIN public.berry_paddles p USING(id) WHERE b.id IS NULL OR p.id IS NULL OR b.attributes IS DISTINCT FROM to_jsonb(p))
 THEN RAISE EXCEPTION 'Cleanup invariants failed'; END IF;
END $verify$;
SELECT 'PASS' result,(SELECT count(*) FROM public.users) profiles,(SELECT count(*) FROM public.berry_paddles) demo_paddles;
ROLLBACK;
