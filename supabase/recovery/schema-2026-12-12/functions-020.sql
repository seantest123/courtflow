-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.berry_my_active_reservations()
 RETURNS TABLE(group_id uuid, court_id uuid, slot_date date, slots time without time zone[], expires_at timestamp with time zone, status text, manual_payment_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select h.group_id,h.court_id,h.slot_date,array_agg(h.start_time order by h.start_time),min(h.expires_at),
case when m.status='awaiting_verification' then 'awaiting_verification' when bool_or(h.state='payment_pending' or h.intent_id is not null) then 'payment_processing' else 'awaiting_payment' end,
m.id
from public.berry_reservation_holds h left join public.berry_manual_payments m on m.hold_group_id=h.group_id and m.user_id=(select auth.uid())
where h.user_id=(select auth.uid()) and (h.state='payment_pending' or (h.state='held' and (h.expires_at>now() or h.intent_id is not null)))
group by h.group_id,h.court_id,h.slot_date,m.id,m.status
order by min(h.created_at) desc;
$function$;

CREATE OR REPLACE FUNCTION public.berry_my_activity_history()
 RETURNS TABLE(event_type text, event_label text, event_detail text, occurred_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select x.event_type,x.event_label,x.event_detail,x.occurred_at
  from (
    select 'account_created'::text event_type,'Account created'::text event_label,null::text event_detail,(u.created_at at time zone 'UTC') occurred_at
    from public.users u where u.id=auth.uid()
    union all
    select 'email_verified'::text,'Email verified'::text,v.email::text,v.verified_at
    from public.berry_email_verifications v
    where v.user_id=auth.uid() and v.verified_at is not null
    union all
    select a.action::text,
      (case a.action when 'ban' then 'Account banned' when 'suspend' then 'Account suspended' when 'reinstate' then 'Account reinstated' when 'credit' then 'Balance credited' when 'debit' then 'Balance adjusted' when 'freeze_balance' then 'Balance frozen' when 'unfreeze_balance' then 'Balance restored' else initcap(replace(a.action,'_',' ')) end)::text,
      (case when a.action='suspend' and a.after_state->>'suspended_until' is not null then 'Until '||to_char((a.after_state->>'suspended_until')::timestamptz at time zone 'Asia/Manila','Mon DD, YYYY · HH12:MI AM') else null end)::text,
      a.created_at
    from public.berry_customer_admin_audit a where a.user_id=auth.uid()
  ) x order by x.occurred_at desc;
$function$;

CREATE OR REPLACE FUNCTION public.berry_my_email_verified()
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from public.berry_email_verifications v where v.user_id=auth.uid() and v.verified_at is not null and lower(v.email)=lower(coalesce((select u.email from auth.users u where u.id=auth.uid()),''))) $function$;

CREATE OR REPLACE FUNCTION public.berry_my_restriction_status()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select jsonb_build_object('banned',coalesce(r.banned,false),'suspended_until',r.suspended_until,'balance_frozen',coalesce(r.balance_frozen,false)) from (select auth.uid() as uid) u left join public.berry_customer_restrictions r on r.user_id=u.uid where u.uid is not null $function$;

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
END;$function$;
