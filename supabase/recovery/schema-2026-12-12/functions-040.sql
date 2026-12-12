-- Reference only; not a complete restore script.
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
end; $function$;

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
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_submit_manual_proof(p_user uuid, p_id uuid, p_reference text, p_path text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v public.berry_manual_payments%rowtype; v_count integer;
begin
 if p_user is null or p_reference is null or char_length(btrim(p_reference)) not between 3 and 100 or p_path is null then raise exception 'Invalid payment proof'; end if;
 select * into v from public.berry_manual_payments where id=p_id and user_id=p_user;
 if not found then raise exception 'Reservation unavailable'; end if;
 perform 1 from public.users where id=p_user for update;
 perform pg_advisory_xact_lock(hashtextextended(v.court_id::text||':'||v.slot_date::text,0));
 select * into v from public.berry_manual_payments where id=p_id and user_id=p_user for update;
 if v.status<>'awaiting_payment' or v.payment_deadline<=clock_timestamp() then raise exception 'Reservation no longer accepts payment proof'; end if;
 if p_path !~ ('^'||p_user::text||'/'||p_id::text||'/[0-9a-f-]{36}\.(png|jpg|webp)$') or not exists(select 1 from storage.objects where bucket_id='berry-payment-receipts' and name=p_path) then raise exception 'Invalid receipt'; end if;
 update public.berry_reservation_holds set state='payment_pending' where group_id=v.hold_group_id and user_id=p_user and state='held' and intent_id is null and expires_at>clock_timestamp();
 get diagnostics v_count=row_count;
 if v_count<>cardinality(v.hours) then raise exception 'Reservation hold expired or incomplete'; end if;
 update public.berry_manual_payments set status='awaiting_verification',receipt_path=p_path,transaction_reference=btrim(p_reference),submitted_at=clock_timestamp() where id=p_id;
 return p_id;
end; $function$;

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
end;$function$;

CREATE OR REPLACE FUNCTION public.berry_submit_request(p_user uuid, p_court uuid, p_date date, p_hours integer[])
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_id uuid; v_hours integer[]; v_mode text;
begin
 select mode into v_mode from public.berry_booking_settings where id=1 for share;
 if v_mode is distinct from 'manual_approval' then raise exception 'Manual reservation requests are unavailable'; end if;
 perform 1 from public.users where id=p_user for update;
 if not found then raise exception 'Customer required'; end if;
 PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 perform public.berry_validate_booking(p_court,p_date,p_hours,'balance');
 select array_agg(h order by h) into v_hours from unnest(p_hours) h;
 if exists(select 1 from public.berry_reservation_holds where court_id=p_court and slot_date=p_date and start_time in (select make_time(h,0,0) from unnest(v_hours) h) and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Slot temporarily reserved'; end if;
 if exists(select 1 from public.berry_reservation_requests where user_id=p_user and court_id=p_court and slot_date=p_date and hours && v_hours and status in ('pending','approved')) then raise exception 'An overlapping request already exists'; end if;
 insert into public.berry_reservation_requests(user_id,court_id,slot_date,hours) values(p_user,p_court,p_date,v_hours) returning id into v_id;
 return v_id;
end; $function$;
