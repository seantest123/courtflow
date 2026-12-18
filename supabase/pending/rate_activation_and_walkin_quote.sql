begin;
set local lock_timeout='5s';
alter table public.courts add column rate_editing_enabled boolean not null default false;
alter table public.courts add constraint berry_rate_editor_locked check (not rate_editing_enabled);
alter table public.courts add constraint berry_rate_activation_gate check (hourly_rate=300);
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
revoke all on function public.berry_admin_walkin_multi_quoted(uuid,date,integer,integer,text,text,numeric) from public,anon;
grant execute on function public.berry_admin_walkin_multi_quoted(uuid,date,integer,integer,text,text,numeric) to authenticated,service_role;
commit;
