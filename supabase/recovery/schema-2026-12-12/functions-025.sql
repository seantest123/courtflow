-- Reference only; not a complete restore script.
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
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),300,'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user;
 INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_publish_event(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.berry_events%rowtype; v_closure uuid;
begin
if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then raise exception 'Administrator required' using errcode='42501'; end if;
select * into e from public.berry_events where id=p_id for update;
if not found or e.status<>'draft' then raise exception 'Draft event required'; end if;
if ((e.event_date+e.start_time) at time zone 'Asia/Manila')<=now() then raise exception 'Event must be in the future'; end if;
if e.reserve_court then
perform pg_advisory_xact_lock(hashtextextended(e.court_id::text||':'||e.event_date::text,0));
if not exists(select 1 from public.courts c where c.id=e.court_id and c.status='active' and e.start_time>=c.hours_start and e.end_time<=c.hours_end) then raise exception 'Court unavailable'; end if;
if extract(minute from e.start_time)<>0 or extract(second from e.start_time)<>0 or extract(minute from e.end_time)<>0 or extract(second from e.end_time)<>0 then raise exception 'Court events must align with hourly slots'; end if;
if exists(select 1 from public.booking_slots s where s.court_id=e.court_id and s.slot_date=e.event_date and s.status='booked' and s.start_time<e.end_time and s.end_time>e.start_time) then raise exception 'Existing court reservation'; end if;
if exists(select 1 from public.berry_reservation_holds h where h.court_id=e.court_id and h.slot_date=e.event_date and h.start_time<e.end_time and h.start_time+interval '1 hour'>e.start_time and (h.state='payment_pending' or (h.state='held' and (h.expires_at>clock_timestamp() or h.intent_id is not null)))) then raise exception 'Active payment hold'; end if;
if exists(select 1 from public.closures c where (c.court_id=e.court_id or c.court_id is null) and ((c.type='recurring_weekly' and lower(c.day_of_week)=lower(to_char(e.event_date,'FMDay'))) or (e.event_date between c.start_date and coalesce(c.end_date,c.start_date) and (c.type is distinct from 'partial_time' or c.start_time is null or c.end_time is null or (e.start_time<c.end_time and e.end_time>c.start_time))))) then raise exception 'Existing court closure'; end if;
insert into public.closures(court_id,type,start_date,end_date,start_time,end_time,reason) values(e.court_id,'partial_time',e.event_date,e.event_date,e.start_time,e.end_time,'Event: '||e.title) returning id into v_closure;
end if;
update public.berry_events set status='published',closure_id=v_closure where id=p_id;
return p_id;
end $function$;

CREATE OR REPLACE FUNCTION public.berry_queue_manual_confirmation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed' THEN
 INSERT INTO public.berry_manual_confirmation_queue(payment_id,booking_id)
 VALUES (NEW.id,NEW.booking_id) ON CONFLICT (payment_id) DO NOTHING;
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.berry_register_test_intent(p_user uuid, p_group uuid, p_intent text, p_method text, p_centavos bigint, p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h public.berry_reservation_holds%ROWTYPE; v_hours integer[]; v_amount numeric; v_count integer;
BEGIN
 PERFORM public.berry_assert_customer_booking(p_user,false);
 IF p_intent IS NULL OR p_intent NOT LIKE 'pi_%' OR p_method IS NULL OR p_method NOT IN ('qrph','gcash') THEN RAISE EXCEPTION 'Invalid payment reference or method'; END IF;
 SELECT * INTO h FROM public.berry_reservation_holds WHERE group_id=p_group AND user_id=p_user LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Hold not found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(h.court_id::text||':'||h.slot_date::text,0));
 PERFORM 1 FROM public.berry_reservation_holds WHERE group_id=p_group FOR UPDATE;
 SELECT count(*),array_agg(extract(hour FROM start_time)::integer ORDER BY start_time) INTO v_count,v_hours FROM public.berry_reservation_holds WHERE group_id=p_group AND user_id=p_user AND court_id=h.court_id AND slot_date=h.slot_date AND state='held' AND intent_id IS NULL AND expires_at>clock_timestamp();
 IF v_count NOT BETWEEN 1 AND 3 OR v_count<>(SELECT count(*) FROM public.berry_reservation_holds WHERE group_id=p_group) THEN RAISE EXCEPTION 'Hold expired or unavailable'; END IF;
 v_amount:=public.berry_validate_booking(h.court_id,h.slot_date,v_hours,p_method);
 IF p_centavos IS NULL OR p_centavos<>v_amount*100 THEN RAISE EXCEPTION 'Payment amount mismatch'; END IF;
 INSERT INTO public.pending_payments(intent_id,user_id,court_id,slot_date,slots,total_amount,payment_method,guest_phone,status,berry_test_mode)
 VALUES(p_intent,p_user,h.court_id,h.slot_date,(SELECT jsonb_agg(jsonb_build_object('hour',n) ORDER BY n) FROM unnest(v_hours) n),v_amount,p_method,p_phone,'pending',true);
 UPDATE public.berry_reservation_holds SET state='payment_pending',intent_id=p_intent WHERE group_id=p_group;
 RETURN jsonb_build_object('success',true,'intentId',p_intent,'amount',v_amount);
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_release_cancelled_test_payment(p_intent text, p_amount_centavos bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.pending_payments%ROWTYPE; n integer;
BEGIN
 SELECT * INTO p FROM public.pending_payments WHERE intent_id=p_intent AND berry_test_mode FOR UPDATE;
 IF NOT FOUND OR p_amount_centavos IS NULL OR p.total_amount IS NULL OR p.total_amount*100<>p_amount_centavos THEN RAISE EXCEPTION 'Invalid test payment'; END IF;
 IF p.status='cancelled' THEN RETURN jsonb_build_object('released',0,'alreadyCancelled',true); END IF;
 IF p.status IS DISTINCT FROM 'pending' OR p.berry_booking_id IS NOT NULL THEN RAISE EXCEPTION 'Payment not eligible for release'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p.court_id::text||':'||p.slot_date::text,0));
 UPDATE public.berry_reservation_holds SET state='released' WHERE intent_id=p_intent AND state='payment_pending' AND user_id=p.user_id;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n NOT BETWEEN 1 AND 3 THEN RAISE EXCEPTION 'Payment hold mismatch'; END IF;
 UPDATE public.pending_payments SET status='cancelled' WHERE id=p.id;
 RETURN jsonb_build_object('released',n,'alreadyCancelled',false);
END; $function$;
