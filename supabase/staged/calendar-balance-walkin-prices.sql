-- Staged only. Requires rate locking and legacy entry-point audit before activation.
CREATE OR REPLACE FUNCTION public.berry_admin_walkin_multi_quoted(p_court uuid, p_date date, p_hour integer, p_duration integer, p_name text, p_phone text, p_expected numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b uuid; amount numeric; hours integer[];
BEGIN
IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
IF p_name IS NULL OR btrim(p_name)='' THEN RAISE EXCEPTION 'Guest name required'; END IF;
IF p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 3 OR p_hour IS NULL OR p_hour NOT BETWEEN 0 AND 22 OR p_hour+p_duration>23 THEN RAISE EXCEPTION 'Invalid duration or start hour'; END IF;
SELECT array_agg(h ORDER BY h) INTO hours FROM generate_series(p_hour,p_hour+p_duration-1) h;
PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
amount:=public.berry_validate_booking(p_court,p_date,hours,'balance');
IF p_expected IS DISTINCT FROM amount THEN RAISE EXCEPTION 'Payment price changed'; END IF;
INSERT INTO public.bookings(user_id,guest_name,guest_phone,total_amount,payment_method,payment_status) VALUES(NULL,btrim(p_name),p_phone,amount,'cash','paid') RETURNING id INTO b;
INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT b,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(hours) h;
RETURN b;
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_pay_balance_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean, p_expected numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view); IF p_expected IS DISTINCT FROM v_amount THEN RAISE EXCEPTION 'Payment price changed'; END IF; IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$;
-- Legacy unquoted multi-slot callers must not allocate mixed prices by averaging.
CREATE OR REPLACE FUNCTION public.berry_admin_walkin_multi(p_court uuid,p_date date,p_hour integer,p_duration integer,p_name text,p_phone text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE b uuid; amount numeric; hours integer[];
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_name IS NULL OR btrim(p_name)='' THEN RAISE EXCEPTION 'Guest name required'; END IF;
 IF p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 3 OR p_hour IS NULL OR p_hour NOT BETWEEN 0 AND 22 OR p_hour+p_duration>23 THEN RAISE EXCEPTION 'Invalid duration or start hour'; END IF;
 SELECT array_agg(h ORDER BY h) INTO hours FROM generate_series(p_hour,p_hour+p_duration-1) h;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 amount:=public.berry_validate_booking(p_court,p_date,hours,'balance');
 IF EXISTS(SELECT 1 FROM public.courts WHERE id=p_court AND (daily_rate_periods IS NOT NULL OR advanced_rate_rules <> '[]'::jsonb)) THEN RAISE EXCEPTION 'Refresh booking interface for current pricing'; END IF;
 RETURN public.berry_admin_walkin_multi_quoted(p_court,p_date,p_hour,p_duration,p_name,p_phone,amount);
END $$;

-- Preserve legacy service-only entry points with exact per-slot allocation.
CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view); IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$;

CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance'); IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$;

REVOKE ALL ON FUNCTION public.berry_pay_balance(uuid,uuid,date,integer[],boolean), public.berry_pay_balance(uuid,uuid,date,integer[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_pay_balance(uuid,uuid,date,integer[],boolean), public.berry_pay_balance(uuid,uuid,date,integer[]) TO service_role;

-- Preserve verified live service-only authorization for quoted balance checkout.
REVOKE ALL ON FUNCTION public.berry_pay_balance_quoted(uuid,uuid,date,integer[],boolean,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_pay_balance_quoted(uuid,uuid,date,integer[],boolean,numeric) TO service_role;
