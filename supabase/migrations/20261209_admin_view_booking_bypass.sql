-- Admin View database support.
-- Safe default: existing callers omit p_admin_view and retain current behavior.
-- Only trusted Edge Functions should ever pass true after independently verifying the admin session.

CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid,p_date date,p_hours integer[],p_method text,p_admin_view boolean DEFAULT false)
RETURNS numeric LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE h integer; st time; en time; base numeric;
BEGIN
 IF p_court IS NULL OR p_date IS NULL OR p_hours IS NULL OR cardinality(p_hours) NOT BETWEEN 1 AND 3 OR array_position(p_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_hours) x) <> cardinality(p_hours) THEN RAISE EXCEPTION 'Select one to three distinct hourly slots'; END IF;
 IF p_method IS NULL OR p_method NOT IN ('qrph','gcash','balance') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
 IF p_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 FOREACH h IN ARRAY p_hours LOOP
  IF h NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF;
  st:=make_time(h,0,0); en:=make_time(h+1,0,0);
  IF ((p_date+st) AT TIME ZONE 'Asia/Manila') <= now() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=p_court AND (c.status='active' OR (p_admin_view AND c.status='maintenance_booking')) AND st>=c.hours_start AND en<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable'; END IF;
  IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=p_court OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(p_date,'FMDay'))) OR (p_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (st<c.end_time AND en>c.start_time))))) THEN RAISE EXCEPTION 'Court closed'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_slots s WHERE s.court_id=p_court AND s.slot_date=p_date AND s.status='booked' AND s.start_time<en AND s.end_time>st) THEN RAISE EXCEPTION 'Slot already booked'; END IF;
 END LOOP;
 base:=300*cardinality(p_hours);
 RETURN round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END);
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid,p_court uuid,p_date date,p_hours integer[],p_admin_view boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true);
 v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view);
 IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),300,'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user;
 INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END; $function$;

REVOKE EXECUTE ON FUNCTION public.berry_validate_booking(uuid,date,integer[],text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_validate_booking(uuid,date,integer[],text,boolean) TO service_role, postgres;
REVOKE EXECUTE ON FUNCTION public.berry_pay_balance(uuid,uuid,date,integer[],boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_pay_balance(uuid,uuid,date,integer[],boolean) TO service_role, postgres;
