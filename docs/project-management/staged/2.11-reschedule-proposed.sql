-- REVIEW ONLY. Do not activate before approval and tests.
BEGIN;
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
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=NEW.court_id AND (c.status='active' OR (trusted_move AND c.status='maintenance_booking')) AND NEW.start_time>=c.hours_start AND NEW.end_time<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable or outside operating hours'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=NEW.court_id OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(NEW.slot_date,'FMDay'))) OR (NEW.slot_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (NEW.start_time<c.end_time AND NEW.end_time>c.start_time))))) THEN RAISE EXCEPTION 'Court closed at selected time'; END IF;
 IF NEW.slot_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 NEW.reminder_sent := false;
 RETURN NEW;
END; $function$
;

CREATE FUNCTION public.berry_admin_view_reschedule(p_actor uuid,p_admin uuid,p_slot uuid,p_date date,p_start time,p_end time) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE moved uuid;
BEGIN
 IF current_user <> 'service_role' OR p_actor IS NULL OR p_admin IS NULL OR NOT EXISTS (SELECT 1 FROM public.users WHERE id=p_admin AND is_admin IS TRUE) OR NOT EXISTS (SELECT 1 FROM auth.users u JOIN public.berry_admin_view_test_accounts a ON a.email=lower(trim(u.email)) WHERE u.id=p_actor AND u.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 PERFORM set_config('berry.reschedule_actor',p_actor::text,true);
 UPDATE public.booking_slots SET slot_date=p_date,start_time=p_start,end_time=p_end WHERE id=p_slot AND status='booked' RETURNING id INTO moved;
 PERFORM set_config('berry.reschedule_actor','',true);
 IF moved IS NULL THEN RAISE EXCEPTION 'Reservation unavailable'; END IF;
 RETURN moved;
END; $$;
REVOKE ALL ON FUNCTION public.berry_admin_view_reschedule(uuid,uuid,uuid,date,time,time) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.berry_admin_view_reschedule(uuid,uuid,uuid,date,time,time) TO service_role;
COMMIT;
