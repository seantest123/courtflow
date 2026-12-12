-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.berry_admin_customer_action(p_user uuid, p_action text, p_reason text, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_amount numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin uuid:=auth.uid(); v_balance numeric; v_new numeric; v_before jsonb; v_after jsonb; v_restr public.berry_customer_restrictions%rowtype;
begin
 if v_admin is null or not public.is_admin(v_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_reason is null or length(btrim(p_reason))=0 or length(p_reason)>2000 then raise exception 'Valid reason required'; end if;
 select balance into v_balance from public.users where id=p_user and is_admin is not true for update;
 if not found then raise exception 'Customer not found'; end if;
 insert into public.berry_customer_restrictions(user_id) values(p_user) on conflict(user_id) do nothing;
 select * into v_restr from public.berry_customer_restrictions where user_id=p_user for update;
 v_before:=to_jsonb(v_restr)||jsonb_build_object('balance',v_balance);
 v_new:=v_balance;
 case p_action
 when 'suspend' then
 if p_until is null or not isfinite(p_until) or p_until<=clock_timestamp() then raise exception 'Future suspension expiry required'; end if;
 if v_restr.banned then raise exception 'Reinstate banned customer first'; end if;
 update public.berry_customer_restrictions set suspended_until=p_until where user_id=p_user;
 when 'ban' then update public.berry_customer_restrictions set banned=true,suspended_until=null where user_id=p_user;
 when 'reinstate' then update public.berry_customer_restrictions set banned=false,suspended_until=null where user_id=p_user;
 when 'freeze' then update public.berry_customer_restrictions set balance_frozen=true where user_id=p_user;
 when 'unfreeze' then update public.berry_customer_restrictions set balance_frozen=false where user_id=p_user;
 when 'credit','deduct' then
 if p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or p_amount<>round(p_amount,2) or v_balance is null or v_balance::text in ('NaN','Infinity','-Infinity') then raise exception 'Invalid balance adjustment'; end if;
 v_new:=v_balance+case when p_action='credit' then p_amount else -p_amount end;
 if v_new<0 then raise exception 'Insufficient balance'; end if;
 update public.users set balance=v_new where id=p_user;
 insert into public.balance_transactions(user_id,amount,type,description) values(p_user,v_new-v_balance,'admin_'||p_action,btrim(p_reason));
 else raise exception 'Unknown action';
 end case;
 select to_jsonb(r)||jsonb_build_object('balance',v_new) into v_after from public.berry_customer_restrictions r where user_id=p_user;
 insert into public.berry_customer_admin_audit(user_id,admin_id,action,reason,before_state,after_state) values(p_user,v_admin,p_action,btrim(p_reason),v_before,v_after);
 return v_after;
end $function$;

CREATE OR REPLACE FUNCTION public.berry_admin_customer_history(p_user uuid)
 RETURNS SETOF berry_customer_admin_audit
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not public.is_admin(auth.uid()) then raise exception 'Administrator required' using errcode='42501'; end if;
 return query select * from public.berry_customer_admin_audit where user_id=p_user order by created_at desc;
end $function$;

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
INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT b,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),300,'booked' FROM unnest(hours) h;
RETURN b;
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_admin_walkin(p_court uuid, p_date date, p_hour integer, p_name text, p_phone text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b uuid; amount numeric;
BEGIN
IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
IF p_name IS NULL OR btrim(p_name)='' THEN RAISE EXCEPTION 'Guest name required'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
amount:=public.berry_validate_booking(p_court,p_date,ARRAY[p_hour],'balance');
INSERT INTO public.bookings(user_id,guest_name,guest_phone,total_amount,payment_method,payment_status) VALUES(NULL,btrim(p_name),p_phone,amount,'cash','paid') RETURNING id INTO b;
INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) VALUES(b,p_court,p_date,make_time(p_hour,0,0),make_time(p_hour+1,0,0),amount,'booked');
RETURN b;
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_assert_customer_booking(p_user uuid, p_balance boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.berry_customer_restrictions%rowtype;
begin
 if auth.role() in ('authenticated','anon') and auth.uid() is distinct from p_user then raise exception 'Access denied' using errcode='42501'; end if;
 perform 1 from public.users where id=p_user for update;
 if not found then raise exception 'Customer not found'; end if;
 select * into r from public.berry_customer_restrictions where user_id=p_user;
 if r.banned or r.suspended_until>clock_timestamp() then raise exception 'Customer booking access restricted' using errcode='42501'; end if;
 if p_balance and r.balance_frozen then raise exception 'Customer balance frozen' using errcode='42501'; end if;
end $function$;
