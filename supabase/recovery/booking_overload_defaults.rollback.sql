begin;
set local lock_timeout='5s';
DROP FUNCTION public.berry_create_hold(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean);
CREATE OR REPLACE FUNCTION public.berry_create_hold(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_group uuid:=gen_random_uuid(); v_expiry timestamptz; v_amount numeric;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode='automatic' FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Automatic booking unavailable'; END IF;
 IF p_user IS NULL THEN RAISE EXCEPTION 'Customer required'; END IF; PERFORM 1 FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,false); PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,p_method,p_admin_view);
 UPDATE public.berry_reservation_holds SET state='released' WHERE court_id=p_court AND slot_date=p_date AND state='held' AND intent_id IS NULL AND expires_at<=clock_timestamp();
 IF EXISTS (SELECT 1 FROM public.berry_reservation_holds WHERE user_id=p_user AND state IN ('held','payment_pending') AND (state='payment_pending' OR expires_at>clock_timestamp())) THEN RAISE EXCEPTION 'Existing active reservation hold'; END IF;
 v_expiry:=clock_timestamp()+interval '15 minutes'; INSERT INTO public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) SELECT p_user,p_court,p_date,make_time(h,0,0),v_expiry,v_group FROM unnest(p_hours) h ORDER BY h;
 RETURN jsonb_build_object('groupId',v_group,'expiresAt',v_expiry,'amount',v_amount);
END;$function$
;
ALTER FUNCTION public.berry_create_hold(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.berry_create_hold(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_create_hold(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean) TO service_role;
DROP FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean);
CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view); IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),300,'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$
;
ALTER FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean) TO service_role;
DROP FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric, p_admin_view boolean);
CREATE OR REPLACE FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric, p_admin_view boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_mode text; v_minutes integer; v_channel public.berry_payment_channels%rowtype; v_amount numeric; v_fee numeric; v_group uuid:=gen_random_uuid(); v_id uuid; v_deadline timestamptz;
begin
 select mode,manual_payment_minutes into v_mode,v_minutes from public.berry_booking_settings where id=1 for share; if v_mode is distinct from 'manual_approval' then raise exception 'Manual payment unavailable'; end if;
 perform 1 from public.users where id=p_user for update; if not found then raise exception 'Customer required'; end if; PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view);
 select * into v_channel from public.berry_payment_channels where id=p_channel and enabled for share; if not found then raise exception 'Payment method unavailable'; end if;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end; if p_expected is null or p_expected<>v_amount+v_fee then raise exception 'Payment price changed'; end if;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h; if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline) returning id into v_id; return v_id;
end;$function$
;
ALTER FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric, p_admin_view boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric, p_admin_view boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric, p_admin_view boolean) TO service_role;
DROP FUNCTION public.berry_submit_request(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean);
CREATE OR REPLACE FUNCTION public.berry_submit_request(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_id uuid; v_hours integer[]; v_mode text;
begin
 select mode into v_mode from public.berry_booking_settings where id=1 for share; if v_mode is distinct from 'manual_approval' then raise exception 'Manual reservation requests are unavailable'; end if;
 perform 1 from public.users where id=p_user for update; if not found then raise exception 'Customer required'; end if; PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); perform public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view);
 select array_agg(h order by h) into v_hours from unnest(p_hours) h;
 if exists(select 1 from public.berry_reservation_holds where court_id=p_court and slot_date=p_date and start_time in (select make_time(h,0,0) from unnest(v_hours) h) and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Slot temporarily reserved'; end if;
 if exists(select 1 from public.berry_reservation_requests where user_id=p_user and court_id=p_court and slot_date=p_date and hours && v_hours and status in ('pending','approved')) then raise exception 'An overlapping request already exists'; end if;
 insert into public.berry_reservation_requests(user_id,court_id,slot_date,hours) values(p_user,p_court,p_date,v_hours) returning id into v_id; return v_id;
end;$function$
;
ALTER FUNCTION public.berry_submit_request(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.berry_submit_request(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_submit_request(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean) TO service_role;
DROP FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean);
CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean DEFAULT false)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h integer; st time; en time; base numeric;
BEGIN
 IF p_court IS NULL OR p_date IS NULL OR p_hours IS NULL OR cardinality(p_hours) NOT BETWEEN 1 AND 3 OR array_position(p_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_hours) x) <> cardinality(p_hours) THEN RAISE EXCEPTION 'Select one to three distinct hourly slots'; END IF;
 IF p_method IS NULL OR p_method NOT IN ('qrph','gcash','balance') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
 IF p_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 FOREACH h IN ARRAY p_hours LOOP
  IF h NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF; st:=make_time(h,0,0); en:=make_time(h+1,0,0);
  IF ((p_date+st) AT TIME ZONE 'Asia/Manila') <= now() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=p_court AND (c.status='active' OR (p_admin_view AND c.status='maintenance_booking')) AND st>=c.hours_start AND en<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable'; END IF;
  IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=p_court OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(p_date,'FMDay'))) OR (p_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (st<c.end_time AND en>c.start_time))))) THEN RAISE EXCEPTION 'Court closed'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_slots s WHERE s.court_id=p_court AND s.slot_date=p_date AND s.status='booked' AND s.start_time<en AND s.end_time>st) THEN RAISE EXCEPTION 'Slot already booked'; END IF;
 END LOOP;
 base:=300*cardinality(p_hours); RETURN round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END);
END;$function$
;
ALTER FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean) TO service_role;
commit;
