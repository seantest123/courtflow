-- Staged only. Existing courts RLS restricts updates to administrators.
CREATE OR REPLACE FUNCTION public.berry_guard_court_rate_schedule()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (NEW.daily_rate_periods IS DISTINCT FROM OLD.daily_rate_periods OR NEW.advanced_rate_rules IS DISTINCT FROM OLD.advanced_rate_rules) AND OLD.rate_editing_enabled IS NOT TRUE THEN RAISE EXCEPTION 'Rate editing disabled'; END IF;
 END IF;
 IF NEW.daily_rate_periods IS NOT NULL OR NEW.advanced_rate_rules <> '[]'::jsonb THEN
  IF NEW.hours_start IS NULL OR NEW.hours_end IS NULL OR extract(minute from NEW.hours_start)<>0 OR extract(second from NEW.hours_start)<>0 OR extract(minute from NEW.hours_end)<>0 OR extract(second from NEW.hours_end)<>0 THEN RAISE EXCEPTION 'Operating hours must use hourly boundaries'; END IF;
  IF NEW.daily_rate_periods IS NOT NULL THEN
   PERFORM public.berry_validate_daily_rate_schedule(NEW.daily_rate_periods,extract(hour from NEW.hours_start)::integer,extract(hour from NEW.hours_end)::integer);
  END IF;
  PERFORM public.berry_validate_advanced_rates(NEW.advanced_rate_rules,extract(hour from NEW.hours_start)::integer,extract(hour from NEW.hours_end)::integer);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER berry_court_rate_schedule_guard BEFORE INSERT OR UPDATE OF daily_rate_periods,advanced_rate_rules,hours_start,hours_end ON public.courts FOR EACH ROW EXECUTE FUNCTION public.berry_guard_court_rate_schedule();

REVOKE ALL ON FUNCTION public.berry_guard_court_rate_schedule() FROM PUBLIC, anon, authenticated;
