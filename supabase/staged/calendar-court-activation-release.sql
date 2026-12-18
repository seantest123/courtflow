-- RELEASE ONLY after all booking paths and authorization are verified. Never apply automatically to live.
BEGIN;
CREATE OR REPLACE FUNCTION public.berry_guard_court_activation()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.booking_enabled IS TRUE THEN RAISE EXCEPTION 'New courts must initially be disabled'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.booking_enabled IS DISTINCT FROM OLD.booking_enabled THEN
  IF current_user <> pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid='public.berry_set_court_booking_enabled(uuid,boolean,boolean)'::regprocedure)) THEN
   RAISE EXCEPTION 'Use the authorized court activation function';
  END IF;
  -- Disabling does not mutate existing reservations, payments or pricing.
 END IF;
 RETURN NEW;
END $$;
COMMIT;
