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
  IF current_user <> pg_get_userbyid((SELECT proowner FROM pg_proc WHERE oid='public.berry_set_court_booking_enabled(uuid,boolean,boolean)'::regprocedure)) THEN
   RAISE EXCEPTION 'Use the authorized court activation function';
  END IF;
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
-- RPC is staged behind the temporary trigger; activation remains locked until release verification.
CREATE OR REPLACE FUNCTION public.berry_set_court_booking_enabled(p_court uuid,p_expected boolean,p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE c public.courts%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_court IS NULL OR p_expected IS NULL OR p_enabled IS NULL THEN RAISE EXCEPTION 'Invalid activation request'; END IF;
 SELECT * INTO c FROM public.courts WHERE id=p_court FOR UPDATE;
 IF NOT FOUND OR c.booking_enabled IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Court configuration changed; refresh and retry'; END IF;
 IF p_enabled THEN
  IF c.hours_start IS NULL OR c.hours_end IS NULL OR c.hours_start>=c.hours_end OR c.hours_end>'23:00'::time OR extract(minute FROM c.hours_start)<>0 OR extract(second FROM c.hours_start)<>0 OR extract(minute FROM c.hours_end)<>0 OR extract(second FROM c.hours_end)<>0 THEN RAISE EXCEPTION 'Invalid operating hours'; END IF;
  IF c.daily_rate_periods IS NOT NULL THEN PERFORM public.berry_validate_daily_rate_schedule(c.daily_rate_periods,extract(hour FROM c.hours_start)::integer,extract(hour FROM c.hours_end)::integer); END IF;
  PERFORM public.berry_validate_advanced_rates(c.advanced_rate_rules,extract(hour FROM c.hours_start)::integer,extract(hour FROM c.hours_end)::integer);
  PERFORM public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,(now() AT TIME ZONE 'Asia/Manila')::date,extract(hour FROM c.hours_start)::integer);
 END IF;
 UPDATE public.courts SET booking_enabled=p_enabled WHERE id=p_court;
 RETURN p_enabled;
END $$;
REVOKE ALL ON FUNCTION public.berry_set_court_booking_enabled(uuid,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.berry_set_court_booking_enabled(uuid,boolean,boolean) TO authenticated;
COMMIT;
