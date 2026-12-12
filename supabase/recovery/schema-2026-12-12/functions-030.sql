-- Reference only; not a complete restore script.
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
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_review_request(p_admin uuid, p_request uuid, p_approve boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.berry_reservation_requests%rowtype; v_mode text; v_group uuid; v_deadline timestamptz;
begin
 if p_admin is null or not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_approve is null then raise exception 'Decision required'; end if;
 select mode into v_mode from public.berry_booking_settings where id=1 for share;
 if v_mode is distinct from 'manual_approval' then raise exception 'Manual approval unavailable'; end if;
 select * into r from public.berry_reservation_requests where id=p_request;
 if not found then raise exception 'Request not found'; end if;
 perform 1 from public.users where id=r.user_id for update;
 perform pg_advisory_xact_lock(hashtextextended(r.court_id::text||':'||r.slot_date::text,0));
 select * into r from public.berry_reservation_requests where id=p_request for update;
 if r.status is distinct from 'pending' then raise exception 'Request already reviewed'; end if;
 if not p_approve then
 update public.berry_reservation_requests set status='declined',reviewed_at=clock_timestamp(),reviewed_by=p_admin where id=p_request;
 return jsonb_build_object('status','declined');
 end if;
 perform public.berry_validate_booking(r.court_id,r.slot_date,r.hours,'balance');
 update public.berry_reservation_holds set state='released' where court_id=r.court_id and slot_date=r.slot_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=r.user_id and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Customer already has an active hold'; end if;
 v_group:=gen_random_uuid();
 select least(clock_timestamp()+interval '30 minutes',min((r.slot_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(r.hours) h;
 if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select r.user_id,r.court_id,r.slot_date,make_time(h,0,0),v_deadline,v_group from unnest(r.hours) h order by h;
 update public.berry_reservation_requests set status='approved',reviewed_at=clock_timestamp(),reviewed_by=p_admin,payment_deadline=v_deadline,hold_group_id=v_group where id=p_request;
 return jsonb_build_object('status','approved','paymentDeadline',v_deadline);
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_save_channel_fee(p_admin uuid, p_id uuid, p_type text, p_value numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ declare v_id uuid; begin if not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if; if p_type is null or p_value is null or p_value<>round(p_value,2) or not ((p_type='none' and p_value=0) or (p_type='fixed' and p_value between 0 and 900) or (p_type='percentage' and p_value between 0 and 100)) then raise exception 'Invalid processing fee'; end if; update public.berry_payment_channels set fee_type=p_type,fee_value=p_value,updated_at=clock_timestamp() where id=p_id returning id into v_id; if not found then raise exception 'Payment method unavailable'; end if; return v_id; end; $function$;

CREATE OR REPLACE FUNCTION public.berry_save_event_draft(p_event jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then raise exception 'Administrator required' using errcode='42501'; end if;
insert into public.berry_events(court_id,title,description,event_type,event_date,start_time,end_time,capacity,reserve_court,registration_mode,fee,award_vip,vip_points,poster_path)
values ((p_event->>'court_id')::uuid,p_event->>'title',coalesce(p_event->>'description',''),p_event->>'event_type',(p_event->>'event_date')::date,(p_event->>'start_time')::time,(p_event->>'end_time')::time,(p_event->>'capacity')::integer,coalesce((p_event->>'reserve_court')::boolean,true),p_event->>'registration_mode',coalesce((p_event->>'fee')::numeric,0),coalesce((p_event->>'award_vip')::boolean,false),coalesce((p_event->>'vip_points')::integer,0),p_event->>'poster_path') returning id into v_id;
return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.berry_save_payment_channel(p_admin uuid, p_id uuid, p_label text, p_name text, p_number text, p_instructions text, p_enabled boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
 if p_admin is null or not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_enabled is null then raise exception 'Enabled setting required'; end if;
 update public.berry_payment_channels set label=btrim(p_label),account_name=nullif(btrim(p_name),''),account_number=nullif(btrim(p_number),''),instructions=nullif(btrim(p_instructions),''),enabled=p_enabled,updated_at=clock_timestamp() where id=p_id returning id into v_id;
 if not found then raise exception 'Payment channel not found'; end if;
 return v_id;
end; $function$;
