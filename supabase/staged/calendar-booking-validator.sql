-- Staged only; activate together with slot snapshot and all payment paths.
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
 -- Lock the facility maintenance authority before the selected court.
 PERFORM 1 FROM public.courts WHERE name='Court 1' AND status='active' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Facility unavailable'; END IF;
 -- Hold the court row stable until the enclosing booking transaction ends.
 PERFORM 1 FROM public.courts WHERE id=p_court AND booking_enabled IS TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Court unavailable'; END IF;
 FOREACH h IN ARRAY p_hours LOOP
 IF h NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF;
 st:=make_time(h,0,0); en:=make_time(h+1,0,0);
 IF ((p_date+st) AT TIME ZONE 'Asia/Manila') <= now() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=p_court AND c.status='active' AND st>=c.hours_start AND en<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=p_court OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(p_date,'FMDay'))) OR (p_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (st<c.end_time AND en>c.start_time))))) THEN RAISE EXCEPTION 'Court closed'; END IF;
 IF EXISTS (SELECT 1 FROM public.booking_slots s WHERE s.court_id=p_court AND s.slot_date=p_date AND s.status='booked' AND s.start_time<en AND s.end_time>st) THEN RAISE EXCEPTION 'Slot already booked'; END IF;
 END LOOP;
 base:=(SELECT sum(public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,x.h)) FROM public.courts c CROSS JOIN unnest(p_hours) AS x(h) WHERE c.id=p_court);
 RETURN CASE WHEN p_method='balance' THEN base ELSE round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END) END;
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h integer; st time; en time; base numeric;
BEGIN
 IF p_court IS NULL OR p_date IS NULL OR p_hours IS NULL OR cardinality(p_hours) NOT BETWEEN 1 AND 3 OR array_position(p_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_hours) x) <> cardinality(p_hours) THEN RAISE EXCEPTION 'Select one to three distinct hourly slots'; END IF;
 IF p_method IS NULL OR p_method NOT IN ('qrph','gcash','balance') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
 IF p_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 -- Lock the facility maintenance authority before the selected court.
 PERFORM 1 FROM public.courts WHERE name='Court 1' AND (status='active' OR (p_admin_view IS TRUE AND status='maintenance_booking')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Facility unavailable'; END IF;
 -- Hold the court row stable until the enclosing booking transaction ends.
 PERFORM 1 FROM public.courts WHERE id=p_court AND booking_enabled IS TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Court unavailable'; END IF;
 FOREACH h IN ARRAY p_hours LOOP
  IF h NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF; st:=make_time(h,0,0); en:=make_time(h+1,0,0);
  IF ((p_date+st) AT TIME ZONE 'Asia/Manila') <= now() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=p_court AND (c.status='active' OR (p_admin_view AND c.status='maintenance_booking')) AND st>=c.hours_start AND en<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable'; END IF;
  IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=p_court OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(p_date,'FMDay'))) OR (p_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (st<c.end_time AND en>c.start_time))))) THEN RAISE EXCEPTION 'Court closed'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_slots s WHERE s.court_id=p_court AND s.slot_date=p_date AND s.status='booked' AND s.start_time<en AND s.end_time>st) THEN RAISE EXCEPTION 'Slot already booked'; END IF;
 END LOOP;
 base:=(SELECT sum(public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,x.h)) FROM public.courts c CROSS JOIN unnest(p_hours) AS x(h) WHERE c.id=p_court); RETURN CASE WHEN p_method='balance' THEN base ELSE round(base*CASE p_method WHEN 'qrph' THEN 1.02 WHEN 'gcash' THEN 1.03 ELSE 1 END) END;
END;$function$;

-- Preserve existing reschedule authorization and add facility/court gates.
CREATE OR REPLACE FUNCTION public.berry_guard_reschedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 trusted_move boolean := current_user='service_role' AND nullif(current_setting('berry.reschedule_actor',true),'') IS NOT NULL;
 actor uuid := auth.uid();
BEGIN
 IF trusted_move THEN actor := current_setting('berry.reschedule_actor',true)::uuid; END IF;
 IF NOT trusted_move AND (current_user NOT IN ('anon','authenticated') OR public.is_admin(auth.uid())) THEN RETURN NEW; END IF;
 IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.id=OLD.booking_id AND b.user_id=actor AND b.payment_status='paid') THEN RAISE EXCEPTION 'Not an eligible booking' USING ERRCODE='42501'; END IF;
 PERFORM public.berry_assert_customer_booking(actor,false);
 IF OLD.status IS DISTINCT FROM 'booked' OR (to_jsonb(NEW)-ARRAY['slot_date','start_time','end_time']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['slot_date','start_time','end_time']) THEN RAISE EXCEPTION 'Only reservation date and time may be changed' USING ERRCODE='42501'; END IF;
 IF OLD.slot_date IS NULL OR OLD.start_time IS NULL OR ((OLD.slot_date+OLD.start_time) AT TIME ZONE 'Asia/Manila') < now()+interval '12 hours' THEN RAISE EXCEPTION 'Reservation is locked within 12 hours'; END IF;
 IF NEW.slot_date IS NULL OR NEW.start_time IS NULL OR NEW.end_time IS NULL OR ((NEW.slot_date+NEW.start_time) AT TIME ZONE 'Asia/Manila') <= now() OR extract(minute FROM NEW.start_time)<>0 OR extract(second FROM NEW.start_time)<>0 OR NEW.end_time-NEW.start_time<>interval '1 hour' THEN RAISE EXCEPTION 'Invalid reservation time'; END IF;
 PERFORM 1 FROM public.courts WHERE name='Court 1' AND (status='active' OR (trusted_move AND status='maintenance_booking')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Facility unavailable'; END IF;
 PERFORM 1 FROM public.courts WHERE id=NEW.court_id AND booking_enabled IS TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Court unavailable'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=NEW.court_id AND (c.status='active' OR (trusted_move AND c.status='maintenance_booking')) AND NEW.start_time>=c.hours_start AND NEW.end_time<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable or outside operating hours'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=NEW.court_id OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(NEW.slot_date,'FMDay'))) OR (NEW.slot_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (NEW.start_time<c.end_time AND NEW.end_time>c.start_time))))) THEN RAISE EXCEPTION 'Court closed at selected time'; END IF;
 IF NEW.slot_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 NEW.reminder_sent := false;
 RETURN NEW;
END; $function$
;
