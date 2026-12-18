-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean DEFAULT false)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h integer; st time; en time; base numeric;
BEGIN
 IF p_court IS NULL OR p_date IS NULL OR p_hours IS NULL OR cardinality(p_hours) NOT BETWEEN 1 AND 3 OR array_position(p_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_hours) x) <> cardinality(p_hours) THEN RAISE EXCEPTION 'Select one to three distinct hourly slots'; END IF;
 IF p_method IS NULL OR p_method NOT IN ('qrph','gcash','balance') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
 IF p_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 FOREACH h IN ARRAY p_hours LOOP
  IF h NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF; st:=make_time(h,0,0); en:=make_time(h+1,0,0);
  IF ((p_date+st) AT TIME ZONE 'Asia/Manila') <= now() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=p_court AND (c.status='active' OR (p_admin_view AND c.status='maintenance_booking')) AND st>=c.hours_start AND en<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable'; END IF;
  IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=p_court OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(p_date,'FMDay'))) OR (p_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (st<c.end_time AND en>c.start_time))))) THEN RAISE EXCEPTION 'Court closed'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_slots s WHERE s.court_id=p_court AND s.slot_date=p_date AND s.status='booked' AND s.start_time<en AND s.end_time>st) THEN RAISE EXCEPTION 'Slot already booked'; END IF;
 END LOOP;
 base:=300*cardinality(p_hours); RETURN round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END);
END;$function$;

CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h integer; st time; en time; base numeric;
BEGIN
 IF p_court IS NULL OR p_date IS NULL OR p_hours IS NULL OR cardinality(p_hours) NOT BETWEEN 1 AND 3 OR array_position(p_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_hours) x) <> cardinality(p_hours) THEN RAISE EXCEPTION 'Select one to three distinct hourly slots'; END IF;
 IF p_method IS NULL OR p_method NOT IN ('qrph','gcash','balance') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
 IF p_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 FOREACH h IN ARRAY p_hours LOOP
 IF h NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF;
 st:=make_time(h,0,0); en:=make_time(h+1,0,0);
 IF ((p_date+st) AT TIME ZONE 'Asia/Manila') <= now() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=p_court AND c.status='active' AND st>=c.hours_start AND en<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=p_court OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(p_date,'FMDay'))) OR (p_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (st<c.end_time AND en>c.start_time))))) THEN RAISE EXCEPTION 'Court closed'; END IF;
 IF EXISTS (SELECT 1 FROM public.booking_slots s WHERE s.court_id=p_court AND s.slot_date=p_date AND s.status='booked' AND s.start_time<en AND s.end_time>st) THEN RAISE EXCEPTION 'Slot already booked'; END IF;
 END LOOP;
 base:=300*cardinality(p_hours);
 RETURN round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END);
END; $function$;

CREATE OR REPLACE FUNCTION public.get_upcoming_reminders()
 RETURNS TABLE(slot_id uuid, slot_date date, start_time time without time zone, end_time time without time zone, email text, name text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
select bs.id,bs.slot_date,bs.start_time,bs.end_time,u.email,u.name from public.booking_slots bs join public.bookings b on b.id=bs.booking_id join public.users u on u.id=b.user_id join public.berry_notification_preferences p on p.user_id=b.user_id and p.booking_reminders where bs.status='booked' and bs.reminder_sent=false and bs.slot_date+bs.start_time > (now() at time zone 'Asia/Manila') and bs.slot_date+bs.start_time <= (now() at time zone 'Asia/Manila')+interval '1 hour'
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.users (id, name, email, phone)
  values (new.id, new.raw_user_meta_data->>'name', new.email, '');
  return new;
end;
$function$;
