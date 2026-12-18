-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.berry_feedback_upload_quota(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$ insert into public.berry_feedback_upload_limits as q(user_id,hour_start) values(p_user,date_trunc('hour',now())) on conflict(user_id,hour_start) do update set attempts=q.attempts+1 returning attempts<=5 $function$;

CREATE OR REPLACE FUNCTION public.berry_guard_booked_hold()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not (new.state='payment_pending' or (new.state='held' and (new.expires_at>clock_timestamp() or new.intent_id is not null))) then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.court_id::text||':'||new.slot_date::text,0));
 if exists(select 1 from public.booking_slots s where s.court_id=new.court_id and s.slot_date=new.slot_date and s.status='booked' and s.start_time<new.start_time+interval '1 hour' and s.end_time>new.start_time) then raise exception 'Reservation slot already booked' using errcode='23505'; end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.berry_guard_held_slot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NEW.status IS DISTINCT FROM 'booked' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
 IF OLD.status='booked' AND (NEW.court_id,NEW.slot_date,NEW.start_time,NEW.end_time) IS NOT DISTINCT FROM (OLD.court_id,OLD.slot_date,OLD.start_time,OLD.end_time) THEN RETURN NEW; END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.court_id::text||':'||NEW.slot_date::text,0));
 IF EXISTS (SELECT 1 FROM public.berry_reservation_holds h WHERE h.court_id=NEW.court_id AND h.slot_date=NEW.slot_date AND h.start_time<NEW.end_time AND h.start_time+interval '1 hour'>NEW.start_time AND (h.state='payment_pending' OR (h.state='held' AND (h.expires_at>clock_timestamp() OR h.intent_id IS NOT NULL)))) THEN
 RAISE EXCEPTION 'Reservation slot is temporarily held' USING ERRCODE='23505';
 END IF;
 RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_guard_profile_financial_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF current_user IN ('anon','authenticated') THEN
 IF TG_OP='INSERT' THEN
 IF NEW.is_admin IS DISTINCT FROM false OR NEW.balance IS DISTINCT FROM 0::numeric OR (NEW.notes IS NOT NULL AND NEW.notes <> '') THEN RAISE EXCEPTION 'Protected profile fields' USING ERRCODE='42501'; END IF;
 ELSE
 IF NEW.is_admin IS DISTINCT FROM OLD.is_admin OR NEW.balance IS DISTINCT FROM OLD.balance OR (NEW.notes IS DISTINCT FROM OLD.notes AND NOT public.is_admin(auth.uid())) THEN RAISE EXCEPTION 'Protected profile fields' USING ERRCODE='42501'; END IF;
 END IF;
 END IF;
 RETURN NEW;
END; $function$;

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
END; $function$;
