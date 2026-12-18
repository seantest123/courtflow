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