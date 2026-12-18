-- STAGED ONLY. Install after pricing columns and validation functions.
-- Release gate intentionally denies new activations until all booking paths are verified.
BEGIN;
CREATE OR REPLACE FUNCTION public.berry_guard_court_activation()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.booking_enabled IS TRUE THEN RAISE EXCEPTION 'New courts must initially be disabled'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.booking_enabled IS DISTINCT FROM OLD.booking_enabled THEN
  IF NEW.booking_enabled THEN
   RAISE EXCEPTION 'Court activation is locked pending compatible booking release';
  END IF;
  -- Disabling does not mutate existing reservations, payments or pricing.
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS berry_court_activation_guard ON public.courts;
CREATE TRIGGER berry_court_activation_guard BEFORE INSERT OR UPDATE OF booking_enabled ON public.courts
FOR EACH ROW EXECUTE FUNCTION public.berry_guard_court_activation();
REVOKE ALL ON FUNCTION public.berry_guard_court_activation() FROM PUBLIC, anon, authenticated;
COMMIT;
