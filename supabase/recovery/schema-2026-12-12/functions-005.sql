-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.berry_calendar_availability(p_court uuid, p_date date)
 RETURNS TABLE(start_time time without time zone, is_mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT s.start_time,coalesce(bool_or(x.mine),false) FROM (
SELECT bs.start_time, (auth.uid() IS NOT NULL AND b.user_id=auth.uid()) AS mine FROM public.booking_slots bs JOIN public.bookings b ON b.id=bs.booking_id WHERE bs.court_id=p_court AND bs.slot_date=p_date AND bs.status='booked'
UNION ALL
SELECT h.start_time,false FROM public.berry_reservation_holds h WHERE h.court_id=p_court AND h.slot_date=p_date AND (h.state='payment_pending' OR (h.state='held' AND (h.expires_at>now() OR h.intent_id IS NOT NULL)))
) x JOIN LATERAL (SELECT x.start_time) s ON true GROUP BY s.start_time ORDER BY s.start_time;
$function$;

CREATE OR REPLACE FUNCTION public.berry_cancel_event_draft(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then raise exception 'Administrator required' using errcode='42501'; end if;
update public.berry_events set status='cancelled' where id=p_id and status='draft' and closure_id is null;
if not found then raise exception 'Unpublished draft required'; end if;
return p_id;
end $function$;

CREATE OR REPLACE FUNCTION public.berry_cancel_unpaid_manual(p_user uuid, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v public.berry_manual_payments%rowtype; n integer;
begin
 if p_user is null then raise exception 'Customer required'; end if;
 select * into v from public.berry_manual_payments where id=p_id and user_id=p_user;
 if not found then raise exception 'Reservation unavailable'; end if;
 perform 1 from public.users where id=p_user for update;
 perform pg_advisory_xact_lock(hashtextextended(v.court_id::text||':'||v.slot_date::text,0));
 select * into v from public.berry_manual_payments where id=p_id and user_id=p_user for update;
 if v.status='cancelled' then return jsonb_build_object('success',true,'status','cancelled'); end if;
 if v.status is distinct from 'awaiting_payment' or v.receipt_path is not null or v.transaction_reference is not null or v.payment_deadline<=clock_timestamp() then raise exception 'Reservation cannot be cancelled'; end if;
 if exists(select 1 from public.berry_reservation_holds where group_id=v.hold_group_id and (user_id<>p_user or state<>'held' or intent_id is not null or expires_at<=clock_timestamp())) then raise exception 'Reservation cannot be cancelled'; end if;
 update public.berry_reservation_holds set state='released' where group_id=v.hold_group_id and user_id=p_user and state='held' and intent_id is null;
 get diagnostics n=row_count;
 if n<>cardinality(v.hours) then raise exception 'Reservation hold mismatch'; end if;
 update public.berry_manual_payments set status='cancelled' where id=p_id;
 return jsonb_build_object('success',true,'status','cancelled');
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_confirm_paddle_launch()
 RETURNS integer
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select berry_private.confirm_paddle_launch(); $function$;

CREATE OR REPLACE FUNCTION public.berry_confirm_test_payment(p_intent text, p_amount_centavos bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.pending_payments%ROWTYPE; v_booking uuid; v_count integer; v_hours integer[];
BEGIN
 SELECT * INTO p FROM public.pending_payments WHERE intent_id=p_intent AND berry_test_mode FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown test payment'; END IF;
 IF p_amount_centavos IS NULL OR p.total_amount IS NULL OR p_amount_centavos<>p.total_amount*100 THEN RAISE EXCEPTION 'Payment amount mismatch'; END IF;
 IF p.status='completed' AND p.berry_booking_id IS NOT NULL THEN RETURN jsonb_build_object('success',true,'bookingId',p.berry_booking_id,'alreadyConfirmed',true); END IF;
 IF p.status IS DISTINCT FROM 'pending' OR p.user_id IS NULL OR p.court_id IS NULL OR p.slot_date IS NULL OR p.payment_method IS NULL OR p.payment_method NOT IN ('qrph','gcash') THEN RAISE EXCEPTION 'Invalid pending payment'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p.court_id::text||':'||p.slot_date::text,0));
 SELECT array_agg((x->>'hour')::integer ORDER BY (x->>'hour')::integer) INTO v_hours FROM jsonb_array_elements(p.slots) x;
 IF v_hours IS NULL OR cardinality(v_hours) NOT BETWEEN 1 AND 3 OR array_position(v_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT h) FROM unnest(v_hours) h)<>cardinality(v_hours) THEN RAISE EXCEPTION 'Invalid payment slots'; END IF;
 SELECT count(*) INTO v_count FROM public.berry_reservation_holds h WHERE h.intent_id=p_intent AND h.state='payment_pending' AND h.user_id=p.user_id AND h.court_id=p.court_id AND h.slot_date=p.slot_date AND h.start_time=ANY(ARRAY(SELECT make_time(n,0,0) FROM unnest(v_hours) n));
 IF v_count<>cardinality(v_hours) OR (SELECT count(*) FROM public.berry_reservation_holds WHERE intent_id=p_intent AND state='payment_pending')<>v_count THEN RAISE EXCEPTION 'Payment hold mismatch'; END IF;
 UPDATE public.berry_reservation_holds SET state='confirmed' WHERE intent_id=p_intent AND state='payment_pending';
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p.user_id,p.total_amount,p.payment_method,'paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p.court_id,p.slot_date,make_time(h,0,0),make_time(h+1,0,0),300,'booked' FROM unnest(v_hours) h ORDER BY h;
 UPDATE public.pending_payments SET status='completed',berry_booking_id=v_booking WHERE id=p.id;
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'alreadyConfirmed',false);
END; $function$;
