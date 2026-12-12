-- Staged: booking-derived emails and atomic reminder/outbox claims.
BEGIN;
CREATE TABLE public.berry_booking_email_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 booking_id uuid NOT NULL REFERENCES public.bookings(id),
 slot_id uuid REFERENCES public.booking_slots(id),
 kind text NOT NULL CHECK (kind IN ('rescheduled','cancelled','converted','reminder','confirmation')),
 old_date date, old_start time, old_end time,
 new_date date, new_start time, new_end time,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','accepted','uncertain','skipped')),
 created_at timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz, finished_at timestamptz
);
CREATE UNIQUE INDEX berry_booking_email_confirmation_once ON public.berry_booking_email_events(booking_id) WHERE kind='confirmation';
CREATE INDEX berry_booking_email_pending ON public.berry_booking_email_events(created_at) WHERE status='pending';
ALTER TABLE public.berry_booking_email_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.berry_booking_email_events FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.berry_booking_email_events TO service_role;
CREATE FUNCTION public.berry_enqueue_booking_status_email() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE event_kind text;
BEGIN
 IF OLD.status<>'booked' THEN RETURN NEW; END IF;
 IF NEW.status IN ('cancelled','converted') THEN event_kind:=NEW.status;
 ELSIF NEW.status='booked' AND (OLD.slot_date,OLD.start_time,OLD.end_time) IS DISTINCT FROM (NEW.slot_date,NEW.start_time,NEW.end_time) THEN event_kind:='rescheduled';
 ELSE RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.bookings WHERE id=NEW.booking_id AND user_id IS NOT NULL) THEN RETURN NEW; END IF;
 INSERT INTO public.berry_booking_email_events(booking_id,slot_id,kind,old_date,old_start,old_end,new_date,new_start,new_end)
 VALUES(NEW.booking_id,NEW.id,event_kind,OLD.slot_date,OLD.start_time,OLD.end_time,NEW.slot_date,NEW.start_time,NEW.end_time);
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.berry_enqueue_booking_status_email() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER berry_enqueue_booking_status_email AFTER UPDATE ON public.booking_slots FOR EACH ROW EXECUTE FUNCTION public.berry_enqueue_booking_status_email();
CREATE FUNCTION public.berry_collect_booking_reminders() RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 WITH eligible AS (
 SELECT s.id FROM public.booking_slots s JOIN public.bookings b ON b.id=s.booking_id
 JOIN public.berry_notification_preferences p ON p.user_id=b.user_id AND p.booking_reminders
 WHERE s.status='booked' AND b.payment_status='paid' AND NOT s.reminder_sent
 AND s.slot_date+s.start_time>(now() AT TIME ZONE 'Asia/Manila')
 AND s.slot_date+s.start_time<=(now() AT TIME ZONE 'Asia/Manila')+interval '1 hour'
 ORDER BY s.slot_date,s.start_time LIMIT 50 FOR UPDATE OF s SKIP LOCKED
 ), claimed AS (
 UPDATE public.booking_slots s SET reminder_sent=true FROM eligible e WHERE s.id=e.id AND NOT s.reminder_sent
 RETURNING s.id,s.booking_id,s.slot_date,s.start_time,s.end_time
 )
 INSERT INTO public.berry_booking_email_events(booking_id,slot_id,kind,new_date,new_start,new_end)
 SELECT booking_id,id,'reminder',slot_date,start_time,end_time FROM claimed;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END; $$;
CREATE FUNCTION public.berry_claim_booking_email_events() RETURNS SETOF public.berry_booking_email_events LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 WITH chosen AS (SELECT id FROM public.berry_booking_email_events WHERE status='pending' ORDER BY created_at,id LIMIT 10 FOR UPDATE SKIP LOCKED)
 UPDATE public.berry_booking_email_events e SET status='sending',claimed_at=now() FROM chosen c WHERE e.id=c.id AND e.status='pending' RETURNING e.*
$$;
CREATE FUNCTION public.berry_enqueue_legacy_confirmation(p_booking uuid) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO public.berry_booking_email_events(booking_id,kind)
 SELECT b.id,'confirmation' FROM public.bookings b WHERE b.id=p_booking AND b.payment_status='paid' AND b.user_id IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.booking_slots s WHERE s.booking_id=b.id AND s.status='booked')
 AND NOT EXISTS(SELECT 1 FROM public.berry_manual_confirmation_queue q WHERE q.booking_id=b.id)
 ON CONFLICT (booking_id) WHERE kind='confirmation' DO NOTHING
$$;
REVOKE ALL ON FUNCTION public.berry_collect_booking_reminders(),public.berry_claim_booking_email_events(),public.berry_enqueue_legacy_confirmation(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.berry_collect_booking_reminders(),public.berry_claim_booking_email_events(),public.berry_enqueue_legacy_confirmation(uuid) TO service_role;
COMMIT;
