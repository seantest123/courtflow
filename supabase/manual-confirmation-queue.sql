BEGIN;
CREATE TABLE public.berry_manual_confirmation_queue (
 payment_id uuid PRIMARY KEY REFERENCES public.berry_manual_payments(id),
 booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','accepted','uncertain')),
 created_at timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz,
 accepted_at timestamptz
);
ALTER TABLE public.berry_manual_confirmation_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.berry_manual_confirmation_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, INSERT ON public.berry_manual_confirmation_queue TO service_role;
CREATE FUNCTION public.berry_queue_manual_confirmation() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed' THEN
 INSERT INTO public.berry_manual_confirmation_queue(payment_id,booking_id)
 VALUES (NEW.id,NEW.booking_id) ON CONFLICT (payment_id) DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.berry_queue_manual_confirmation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_queue_manual_confirmation() TO service_role;
CREATE TRIGGER berry_queue_manual_confirmation AFTER UPDATE OF status ON public.berry_manual_payments
FOR EACH ROW EXECUTE FUNCTION public.berry_queue_manual_confirmation();
COMMIT;
