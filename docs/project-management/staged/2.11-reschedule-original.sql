BEGIN;
CREATE OR REPLACE FUNCTION public.berry_guard_reschedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF current_user NOT IN ('anon','authenticated') OR public.is_admin(auth.uid()) THEN RETURN NEW; END IF;
 IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.id=OLD.booking_id AND b.user_id=auth.uid() AND b.payment_status='paid') THEN RAISE EXCEPTION 'Not an eligible booking' USING ERRCODE='42501'; END IF;
 PERFORM public.berry_assert_customer_booking(auth.uid(),false);
 IF OLD.status IS DISTINCT FROM 'booked' OR (to_jsonb(NEW)-ARRAY['slot_date','start_time','end_time']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['slot_date','start_time','end_time']) THEN RAISE EXCEPTION 'Only reservation date and time may be changed' USING ERRCODE='42501'; END IF;
 IF OLD.slot_date IS NULL OR OLD.start_time IS NULL OR ((OLD.slot_date+OLD.start_time) AT TIME ZONE 'Asia/Manila') < now()+interval '12 hours' THEN RAISE EXCEPTION 'Reservation is locked within 12 hours'; END IF;
 IF NEW.slot_date IS NULL OR NEW.start_time IS NULL OR NEW.end_time IS NULL OR ((NEW.slot_date+NEW.start_time) AT TIME ZONE 'Asia/Manila') <= now() OR extract(minute FROM NEW.start_time)<>0 OR extract(second FROM NEW.start_time)<>0 OR NEW.end_time-NEW.start_time<>interval '1 hour' THEN RAISE EXCEPTION 'Invalid reservation time'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=NEW.court_id AND c.status='active' AND NEW.start_time>=c.hours_start AND NEW.end_time<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable or outside operating hours'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=NEW.court_id OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(NEW.slot_date,'FMDay'))) OR (NEW.slot_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (NEW.start_time<c.end_time AND NEW.end_time>c.start_time))))) THEN RAISE EXCEPTION 'Court closed at selected time'; END IF;
 IF NEW.slot_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 NEW.reminder_sent := false;
 RETURN NEW;
END; $function$
;

DROP FUNCTION IF EXISTS public.berry_admin_view_reschedule(uuid,uuid,text,uuid,date,time,time);
COMMIT;
