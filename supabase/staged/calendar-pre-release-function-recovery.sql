-- Pre-release function definitions only. Not a full database rollback. Review dependencies and ACL before use.
-- berry_admin_walkin_multi_quoted(uuid,date,integer,integer,text,text,numeric) ACL: {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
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
INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT b,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),amount/cardinality(hours),'booked' FROM unnest(hours) h;
RETURN b;
END; $function$
;

-- berry_admin_walkin_multi(uuid,date,integer,integer,text,text) ACL: {postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_admin_walkin_multi(p_court uuid, p_date date, p_hour integer, p_duration integer, p_name text, p_phone text)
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
INSERT INTO public.bookings(user_id,guest_name,guest_phone,total_amount,payment_method,payment_status) VALUES(NULL,btrim(p_name),p_phone,amount,'cash','paid') RETURNING id INTO b;
INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT b,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),amount/cardinality(hours),'booked' FROM unnest(hours) h;
RETURN b;
END; $function$
;

-- berry_guard_reschedule() ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_guard_reschedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 trusted_move boolean := current_user='service_role' AND nullif(current_setting('berry.reschedule_actor',true),'') IS NOT NULL;
 actor uuid := auth.uid();
BEGIN
 IF trusted_move THEN actor := current_setting('berry.reschedule_actor',true)::uuid; END IF;
 IF NOT trusted_move AND (current_user NOT IN ('anon','authenticated') OR public.is_admin(auth.uid())) THEN RETURN NEW; END IF;
 IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.id=OLD.booking_id AND b.user_id=actor AND b.payment_status='paid') THEN RAISE EXCEPTION 'Not an eligible booking' USING ERRCODE='42501'; END IF;
 PERFORM public.berry_assert_customer_booking(actor,false);
 IF OLD.status IS DISTINCT FROM 'booked' OR (to_jsonb(NEW)-ARRAY['slot_date','start_time','end_time']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['slot_date','start_time','end_time']) THEN RAISE EXCEPTION 'Only reservation date and time may be changed' USING ERRCODE='42501'; END IF;
 IF OLD.slot_date IS NULL OR OLD.start_time IS NULL OR ((OLD.slot_date+OLD.start_time) AT TIME ZONE 'Asia/Manila') < now()+interval '12 hours' THEN RAISE EXCEPTION 'Reservation is locked within 12 hours'; END IF;
 IF NEW.slot_date IS NULL OR NEW.start_time IS NULL OR NEW.end_time IS NULL OR ((NEW.slot_date+NEW.start_time) AT TIME ZONE 'Asia/Manila') <= now() OR extract(minute FROM NEW.start_time)<>0 OR extract(second FROM NEW.start_time)<>0 OR NEW.end_time-NEW.start_time<>interval '1 hour' THEN RAISE EXCEPTION 'Invalid reservation time'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=NEW.court_id AND (c.status='active' OR (trusted_move AND c.status='maintenance_booking')) AND NEW.start_time>=c.hours_start AND NEW.end_time<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable or outside operating hours'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=NEW.court_id OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(NEW.slot_date,'FMDay'))) OR (NEW.slot_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (NEW.start_time<c.end_time AND NEW.end_time>c.start_time))))) THEN RAISE EXCEPTION 'Court closed at selected time'; END IF;
 IF NEW.slot_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 NEW.reminder_sent := false;
 RETURN NEW;
END; $function$
;

-- berry_pay_balance_quoted(uuid,uuid,date,integer[],boolean,numeric) ACL: {postgres=X/postgres,service_role=X/postgres}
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

-- berry_pay_balance(uuid,uuid,date,integer[],boolean) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean)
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
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),v_amount/cardinality(p_hours),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$
;

-- berry_pay_balance(uuid,uuid,date,integer[]) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true);
 v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance');
 IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),v_amount/cardinality(p_hours),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user;
 INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END; $function$
;

-- berry_review_manual_payment(uuid,uuid,boolean,numeric,text) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_review_manual_payment(p_admin uuid, p_id uuid, p_confirm boolean, p_received numeric, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v public.berry_manual_payments%rowtype; v_booking uuid; v_count integer;
begin
 if p_admin is null or not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_confirm is null then raise exception 'Decision required'; end if;
 select * into v from public.berry_manual_payments where id=p_id;
 if not found then raise exception 'Reservation not found'; end if;
 perform 1 from public.users where id=v.user_id for update;
 perform pg_advisory_xact_lock(hashtextextended(v.court_id::text||':'||v.slot_date::text,0));
 select * into v from public.berry_manual_payments where id=p_id for update;
 if p_confirm and v.status='confirmed' then return jsonb_build_object('success',true,'bookingId',v.booking_id,'status',v.status); end if;
 if not p_confirm and v.status='rejected' then return jsonb_build_object('success',true,'status',v.status); end if;
 if v.status<>'awaiting_verification' then raise exception 'Reservation not awaiting verification'; end if;
 if not p_confirm and (p_reason is null or char_length(btrim(p_reason)) not between 3 and 1000) then raise exception 'Rejection reason required'; end if;
 if p_confirm and p_received is distinct from v.amount then raise exception 'Received amount must match reservation amount'; end if;
 select count(*) into v_count from public.berry_reservation_holds where group_id=v.hold_group_id and user_id=v.user_id and court_id=v.court_id and slot_date=v.slot_date and state='payment_pending' and intent_id is null and start_time=any(array(select make_time(h,0,0) from unnest(v.hours) h));
 if v_count<>cardinality(v.hours) or (select count(*) from public.berry_reservation_holds where group_id=v.hold_group_id and state in ('held','payment_pending'))<>v_count then raise exception 'Reservation hold mismatch'; end if;
 if p_confirm then
 update public.berry_reservation_holds set state='confirmed' where group_id=v.hold_group_id and state='payment_pending';
 insert into public.bookings(user_id,total_amount,payment_method,payment_status) values(v.user_id,v.amount,'manual','paid') returning id into v_booking;
 insert into public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) select v_booking,v.court_id,v.slot_date,make_time(h,0,0),make_time(h+1,0,0),v.rental_amount/cardinality(v.hours),'booked' from unnest(v.hours) h order by h;
 update public.berry_manual_payments set status='confirmed',booking_id=v_booking,reviewed_by=p_admin,reviewed_at=clock_timestamp() where id=p_id;
 return jsonb_build_object('success',true,'bookingId',v_booking,'status','confirmed');
 else
 update public.berry_reservation_holds set state='released' where group_id=v.hold_group_id and state='payment_pending';
 update public.berry_manual_payments set status='rejected',rejection_reason=btrim(p_reason),reviewed_by=p_admin,reviewed_at=clock_timestamp() where id=p_id;
 return jsonb_build_object('success',true,'status','rejected');
 end if;
end; $function$
;

-- berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric,boolean) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric, p_admin_view boolean)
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

-- berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_mode text; v_minutes integer; v_channel public.berry_payment_channels%rowtype; v_amount numeric; v_fee numeric; v_group uuid:=gen_random_uuid(); v_id uuid; v_deadline timestamptz;
begin
 select mode,manual_payment_minutes into v_mode,v_minutes from public.berry_booking_settings where id=1 for share;
 if v_mode is distinct from 'manual_approval' then raise exception 'Manual payment unavailable'; end if;
 perform 1 from public.users where id=p_user for update;
 if not found then raise exception 'Customer required'; end if;
 PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance');
 select * into v_channel from public.berry_payment_channels where id=p_channel and enabled for share;
 if not found then raise exception 'Payment method unavailable'; end if;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end;
 if p_expected is null or p_expected<>v_amount+v_fee then raise exception 'Payment price changed'; end if;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h;
 if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline) returning id into v_id;
 return v_id;
end; $function$
;

-- berry_start_manual_payment(uuid,uuid,date,integer[],uuid) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_start_manual_payment(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_mode text; v_minutes integer; v_channel public.berry_payment_channels%rowtype; v_amount numeric; v_fee numeric; v_group uuid:=gen_random_uuid(); v_id uuid; v_deadline timestamptz;
begin
 select mode,manual_payment_minutes into v_mode,v_minutes from public.berry_booking_settings where id=1 for share;
 if v_mode is distinct from 'manual_approval' then raise exception 'Manual payment unavailable'; end if;
 perform 1 from public.users where id=p_user for update;
 if not found then raise exception 'Customer required'; end if;
 PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance');
 select * into v_channel from public.berry_payment_channels where id=p_channel and enabled for share;
 if not found then raise exception 'Payment method unavailable'; end if;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h;
 if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline) returning id into v_id;
 return v_id;
end; $function$
;

-- berry_validate_booking(uuid,date,integer[],text,boolean) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean)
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
 base:=(SELECT hourly_rate FROM public.courts WHERE id=p_court)*cardinality(p_hours); RETURN CASE WHEN p_method='balance' THEN base ELSE round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END) END;
END;$function$
;

-- berry_validate_booking(uuid,date,integer[],text) ACL: {postgres=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text)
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
 IF h NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF;
 st:=make_time(h,0,0); en:=make_time(h+1,0,0);
 IF ((p_date+st) AT TIME ZONE 'Asia/Manila') <= now() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=p_court AND c.status='active' AND st>=c.hours_start AND en<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=p_court OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(p_date,'FMDay'))) OR (p_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (st<c.end_time AND en>c.start_time))))) THEN RAISE EXCEPTION 'Court closed'; END IF;
 IF EXISTS (SELECT 1 FROM public.booking_slots s WHERE s.court_id=p_court AND s.slot_date=p_date AND s.status='booked' AND s.start_time<en AND s.end_time>st) THEN RAISE EXCEPTION 'Slot already booked'; END IF;
 END LOOP;
 base:=(SELECT hourly_rate FROM public.courts WHERE id=p_court)*cardinality(p_hours);
 RETURN CASE WHEN p_method='balance' THEN base ELSE round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END) END;
END; $function$
;
