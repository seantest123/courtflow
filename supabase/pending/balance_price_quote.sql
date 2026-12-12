begin;
CREATE OR REPLACE FUNCTION public.berry_pay_balance_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean, p_expected numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view); IF p_expected IS DISTINCT FROM v_amount THEN RAISE EXCEPTION 'Payment price changed'; END IF; IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),v_amount/cardinality(p_hours),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$
;
revoke all on function public.berry_pay_balance_quoted(uuid,uuid,date,integer[],boolean,numeric) from public,anon,authenticated;
grant execute on function public.berry_pay_balance_quoted(uuid,uuid,date,integer[],boolean,numeric) to service_role;
commit;
