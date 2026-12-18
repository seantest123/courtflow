-- Staged only. Requires atomic rate configuration locking and snapshot sum/coverage validation before activation.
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
 insert into public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) select v_booking,v.court_id,v.slot_date,make_time(h,0,0),make_time(h+1,0,0),CASE WHEN v.slot_price_snapshot IS NULL THEN v.rental_amount/cardinality(v.hours) ELSE (v.slot_price_snapshot->>h::text)::numeric END,'booked' from unnest(v.hours) h order by h;
 update public.berry_manual_payments set status='confirmed',booking_id=v_booking,reviewed_by=p_admin,reviewed_at=clock_timestamp() where id=p_id;
 return jsonb_build_object('success',true,'bookingId',v_booking,'status','confirmed');
 else
 update public.berry_reservation_holds set state='released' where group_id=v.hold_group_id and state='payment_pending';
 update public.berry_manual_payments set status='rejected',rejection_reason=btrim(p_reason),reviewed_by=p_admin,reviewed_at=clock_timestamp() where id=p_id;
 return jsonb_build_object('success',true,'status','rejected');
 end if;
end; $function$;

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
 IF v_channel.fee_type IS NULL OR v_channel.fee_type NOT IN ('none','fixed','percentage') OR v_channel.fee_value IS NULL OR v_channel.fee_value::text IN ('NaN','Infinity','-Infinity') OR v_channel.fee_value<0 OR v_channel.fee_value<>round(v_channel.fee_value,2) OR (v_channel.fee_type='none' AND v_channel.fee_value<>0) OR (v_channel.fee_type='fixed' AND v_channel.fee_value>900) OR (v_channel.fee_type='percentage' AND v_channel.fee_value>100) THEN RAISE EXCEPTION 'Invalid configured processing fee'; END IF;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end;
 if p_expected is null or p_expected<>v_amount+v_fee then raise exception 'Payment price changed'; end if;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h;
 if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline,slot_price_snapshot) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline,(SELECT jsonb_object_agg(h::text,public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h)) FROM public.courts c CROSS JOIN unnest(p_hours) h WHERE c.id=p_court)) returning id into v_id;
 return v_id;
end; $function$;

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
 IF v_channel.fee_type IS NULL OR v_channel.fee_type NOT IN ('none','fixed','percentage') OR v_channel.fee_value IS NULL OR v_channel.fee_value::text IN ('NaN','Infinity','-Infinity') OR v_channel.fee_value<0 OR v_channel.fee_value<>round(v_channel.fee_value,2) OR (v_channel.fee_type='none' AND v_channel.fee_value<>0) OR (v_channel.fee_type='fixed' AND v_channel.fee_value>900) OR (v_channel.fee_type='percentage' AND v_channel.fee_value>100) THEN RAISE EXCEPTION 'Invalid configured processing fee'; END IF;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end; if p_expected is null or p_expected<>v_amount+v_fee then raise exception 'Payment price changed'; end if;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h; if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline,slot_price_snapshot) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline,(SELECT jsonb_object_agg(h::text,public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h)) FROM public.courts c CROSS JOIN unnest(p_hours) h WHERE c.id=p_court)) returning id into v_id; return v_id;
end;$function$;
-- Legacy service-only checkout must also preserve exact slot snapshots.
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
 IF v_channel.fee_type IS NULL OR v_channel.fee_type NOT IN ('none','fixed','percentage') OR v_channel.fee_value IS NULL OR v_channel.fee_value::text IN ('NaN','Infinity','-Infinity') OR v_channel.fee_value<0 OR v_channel.fee_value<>round(v_channel.fee_value,2) OR (v_channel.fee_type='none' AND v_channel.fee_value<>0) OR (v_channel.fee_type='fixed' AND v_channel.fee_value>900) OR (v_channel.fee_type='percentage' AND v_channel.fee_value>100) THEN RAISE EXCEPTION 'Invalid configured processing fee'; END IF;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h;
 if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline,slot_price_snapshot) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline,(SELECT jsonb_object_agg(h::text,public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h)) FROM public.courts c CROSS JOIN unnest(p_hours) h WHERE c.id=p_court)) returning id into v_id;
 return v_id;
end; $function$;


REVOKE ALL ON FUNCTION public.berry_start_manual_payment(uuid,uuid,date,integer[],uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_start_manual_payment(uuid,uuid,date,integer[],uuid) TO service_role;

-- Explicit service-only boundary for caller-supplied user/admin identities.
REVOKE ALL ON FUNCTION public.berry_review_manual_payment(uuid,uuid,boolean,numeric,text), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_review_manual_payment(uuid,uuid,boolean,numeric,text), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric,boolean) TO service_role;
