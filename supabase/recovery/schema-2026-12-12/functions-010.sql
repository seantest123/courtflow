-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.berry_convert_balance(p_user uuid, p_slot uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_slot public.booking_slots%ROWTYPE; v_booking public.bookings%ROWTYPE; v_count integer; v_rank integer; v_credit numeric; v_cents numeric;
BEGIN
 PERFORM public.berry_assert_customer_booking(p_user,false);
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 SELECT s.* INTO v_slot FROM public.booking_slots s JOIN public.bookings b ON b.id=s.booking_id WHERE s.id=p_slot AND b.user_id=p_user FOR UPDATE OF s,b;
 IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found'; END IF;
 SELECT * INTO v_booking FROM public.bookings WHERE id=v_slot.booking_id;
 IF v_slot.status IS DISTINCT FROM 'booked' OR v_booking.payment_status IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'Booking is not eligible for conversion'; END IF;
 IF v_slot.slot_date IS NULL OR v_slot.start_time IS NULL OR ((v_slot.slot_date+v_slot.start_time) AT TIME ZONE 'Asia/Manila') < clock_timestamp()+interval '12 hours' THEN RAISE EXCEPTION 'Too close to start time to convert'; END IF;
 IF v_booking.total_amount IS NULL OR v_booking.total_amount<=0 OR v_booking.total_amount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid booking amount'; END IF;
 SELECT count(*),count(*) FILTER (WHERE id<=p_slot) INTO v_count,v_rank FROM public.booking_slots WHERE booking_id=v_booking.id;
 v_cents:=round(v_booking.total_amount*100);
 v_credit:=(floor(v_cents/v_count)+CASE WHEN v_rank<=mod(v_cents,v_count) THEN 1 ELSE 0 END)/100;
 UPDATE public.booking_slots SET status='converted' WHERE id=p_slot;
 UPDATE public.users SET balance=v_balance+v_credit WHERE id=p_user;
 INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,v_credit,'conversion','Converted booking on '||v_slot.slot_date::text||' '||to_char(v_slot.start_time,'HH24:MI'));
 RETURN jsonb_build_object('success',true,'creditAmount',v_credit,'newBalance',v_balance+v_credit);
END; $function$;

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
END;$function$;

CREATE OR REPLACE FUNCTION public.berry_create_hold(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_method text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_group uuid:=gen_random_uuid(); v_expiry timestamptz; v_amount numeric;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode='automatic' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Automatic booking unavailable'; END IF;
 IF p_user IS NULL THEN RAISE EXCEPTION 'Customer required'; END IF;
 PERFORM 1 FROM public.users WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,false);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,p_method);
 UPDATE public.berry_reservation_holds SET state='released' WHERE court_id=p_court AND slot_date=p_date AND state='held' AND intent_id IS NULL AND expires_at<=clock_timestamp();
 IF EXISTS (SELECT 1 FROM public.berry_reservation_holds WHERE user_id=p_user AND state IN ('held','payment_pending') AND (state='payment_pending' OR expires_at>clock_timestamp())) THEN RAISE EXCEPTION 'Existing active reservation hold'; END IF;
 v_expiry:=clock_timestamp()+interval '15 minutes';
 INSERT INTO public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id)
 SELECT p_user,p_court,p_date,make_time(h,0,0),v_expiry,v_group FROM unnest(p_hours) h ORDER BY h;
 RETURN jsonb_build_object('groupId',v_group,'expiresAt',v_expiry,'amount',v_amount);
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_edit_event_draft(p_id uuid, p_event jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then raise exception 'Administrator required' using errcode='42501'; end if;
update public.berry_events set title=p_event->>'title',description=coalesce(p_event->>'description',''),event_type=p_event->>'event_type',event_date=(p_event->>'event_date')::date,start_time=(p_event->>'start_time')::time,end_time=(p_event->>'end_time')::time,capacity=(p_event->>'capacity')::integer,reserve_court=coalesce((p_event->>'reserve_court')::boolean,true),registration_mode=p_event->>'registration_mode',fee=coalesce((p_event->>'fee')::numeric,0),award_vip=coalesce((p_event->>'award_vip')::boolean,false),vip_points=coalesce((p_event->>'vip_points')::integer,0),poster_path=case when p_event ? 'poster_path' then p_event->>'poster_path' else poster_path end where id=p_id and status='draft';
if not found then raise exception 'Draft event required'; end if;
return p_id;
end $function$;

CREATE OR REPLACE FUNCTION public.berry_expire_unpaid_holds()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  n integer;
begin
  update public.berry_reservation_holds
  set state='released'
  where state='held'
    and intent_id is null
    and expires_at<=clock_timestamp();
  get diagnostics n=row_count;

  update public.berry_manual_payments
  set status='expired'
  where status='awaiting_payment'
    and payment_deadline<=clock_timestamp()
    and receipt_path is null
    and transaction_reference is null
    and submitted_at is null;

  return n;
end;
$function$;
