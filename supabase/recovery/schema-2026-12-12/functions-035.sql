-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.berry_save_payment_deadline(p_admin uuid, p_minutes integer)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if p_admin is null or not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_minutes is null or p_minutes not between 5 and 60 then raise exception 'Deadline must be 5 to 60 minutes'; end if;
 update public.berry_booking_settings set manual_payment_minutes=p_minutes where id=1;
 if not found then raise exception 'Settings unavailable'; end if;
 return p_minutes;
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_set_advance_booking_months(p_months integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION 'Invalid booking window'; END IF;
UPDATE public.berry_booking_settings SET advance_booking_months=p_months WHERE id=1;
IF NOT FOUND THEN RAISE EXCEPTION 'Settings unavailable'; END IF;
RETURN p_months;
END $function$;

CREATE OR REPLACE FUNCTION public.berry_set_booking_mode(p_admin uuid, p_mode text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if p_admin is null or not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_mode is null or p_mode not in ('automatic','manual_approval','admin_only') then raise exception 'Invalid booking mode'; end if;
 perform 1 from public.berry_booking_settings where id=1 for update;
 if not found then raise exception 'Settings unavailable'; end if;
 if p_mode='manual_approval' and not exists(select 1 from public.berry_payment_channels where enabled) then raise exception 'Enable a payment method first'; end if;
 update public.berry_booking_settings set mode=p_mode where id=1;
 return p_mode;
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_set_payment_qr(p_admin uuid, p_id uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_old text;
begin
 if p_admin is null or not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_path is not null and (p_path !~ ('^'||p_id::text||'/[0-9a-f-]{36}\.(png|jpg|webp)$') or not exists(select 1 from storage.objects where bucket_id='berry-payment-qr' and name=p_path)) then raise exception 'Invalid QR image'; end if;
 select qr_path into v_old from public.berry_payment_channels where id=p_id for update;
 if not found then raise exception 'Payment channel not found'; end if;
 update public.berry_payment_channels set qr_path=p_path,updated_at=clock_timestamp() where id=p_id;
 return v_old;
end; $function$;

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
end;$function$;
