-- Coordinated release candidate. Do not execute on shared database without approval.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.courts IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
IF (SELECT count(*) FROM public.courts)<>1 OR NOT EXISTS(SELECT 1 FROM public.courts WHERE name='Court 1' AND status='maintenance_booking' AND hours_start='05:00' AND hours_end='23:00') OR EXISTS(SELECT 1 FROM public.berry_manual_payments WHERE status IN ('awaiting_payment','awaiting_verification')) OR EXISTS(SELECT 1 FROM public.berry_reservation_holds WHERE state='payment_pending' OR (state='held' AND (expires_at>now() OR intent_id IS NOT NULL))) THEN RAISE EXCEPTION 'Release preflight changed'; END IF;
END $$;

-- Source: daily-rate-periods 80fd03c6967f89b8aa98e972958f30c956a7a4cc
-- Staged, not applied. Daily pricing periods, opt-in per court.
ALTER TABLE public.courts ADD COLUMN IF NOT EXISTS daily_rate_periods jsonb;
CREATE OR REPLACE FUNCTION public.berry_daily_rate(p_periods jsonb,p_fallback numeric,p_hour integer)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $$
DECLARE r jsonb; result numeric; matches integer:=0; lo integer; hi integer; rate numeric;
BEGIN
 IF p_hour IS NULL OR p_hour NOT BETWEEN 0 AND 22 THEN RAISE EXCEPTION 'Invalid hour'; END IF;
 IF p_periods IS NULL THEN
  IF p_fallback IS NULL OR p_fallback::text IN ('NaN','Infinity','-Infinity') OR p_fallback<=0 OR p_fallback>1666666666.66 OR p_fallback<>round(p_fallback,2) THEN RAISE EXCEPTION 'Invalid fallback rate'; END IF;
  RETURN p_fallback;
 END IF;
 IF jsonb_typeof(p_periods) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid pricing periods'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_periods) LOOP
  IF jsonb_typeof(r->'start') IS DISTINCT FROM 'number' OR jsonb_typeof(r->'end') IS DISTINCT FROM 'number' OR jsonb_typeof(r->'rate') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid pricing period'; END IF;
  IF (r->>'start')::numeric<>trunc((r->>'start')::numeric) OR (r->>'end')::numeric<>trunc((r->>'end')::numeric) THEN RAISE EXCEPTION 'Invalid fractional hour'; END IF;
  lo:=(r->>'start')::integer; hi:=(r->>'end')::integer; rate:=(r->>'rate')::numeric;
  IF lo<0 OR hi>23 OR lo>=hi OR rate::text IN ('NaN','Infinity','-Infinity') OR rate<=0 OR rate>1666666666.66 OR rate<>round(rate,2) THEN RAISE EXCEPTION 'Invalid pricing period'; END IF;
  IF p_hour>=lo AND p_hour<hi THEN matches:=matches+1; result:=rate; END IF;
 END LOOP;
 IF matches<>1 THEN RAISE EXCEPTION 'Missing or overlapping pricing period'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.berry_daily_rate(jsonb,numeric,integer) FROM PUBLIC;
-- Activation requires complete coverage validation, admin authorization,
-- atomic quote snapshots and all booking paths updated.


-- Source: pricing-validation 65bce8c9f64f3507fb4b1a85a656d33605b2a270
-- Staged; apply after calendar-daily-rate-periods.sql.
CREATE OR REPLACE FUNCTION public.berry_validate_daily_rate_schedule(p_periods jsonb,p_open integer,p_close integer)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $$
DECLARE h integer; r jsonb;
BEGIN
 IF p_open IS NULL OR p_close IS NULL OR p_open<0 OR p_close>23 OR p_open>=p_close THEN RAISE EXCEPTION 'Invalid operating hours'; END IF;
 IF jsonb_typeof(p_periods) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Pricing periods required'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_periods) LOOP
  IF jsonb_typeof(r->'start') IS DISTINCT FROM 'number' OR jsonb_typeof(r->'end') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid period boundaries'; END IF;
  IF (r->>'start')::integer<p_open OR (r->>'end')::integer>p_close THEN RAISE EXCEPTION 'Pricing period outside operating hours'; END IF;
 END LOOP;
 FOR h IN p_open..p_close-1 LOOP
  PERFORM public.berry_daily_rate(p_periods,NULL,h);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.berry_validate_daily_rate_schedule(jsonb,integer,integer) FROM PUBLIC;


-- Source: advanced-pricing 3fc7b38723ce6603a88009b70e0583938d06214b
-- Staged only. Requires configuration validation and caller integration before activation.
ALTER TABLE public.courts ADD COLUMN IF NOT EXISTS advanced_rate_rules jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE OR REPLACE FUNCTION public.berry_date_rate(p_periods jsonb,p_fallback numeric,p_rules jsonb,p_date date,p_hour integer)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $$
DECLARE r jsonb; base numeric; result numeric; priority integer; best integer:=0; tied boolean:=false; lo integer; hi integer; rate numeric; applies boolean; kind text;
BEGIN
 IF p_date IS NULL THEN RAISE EXCEPTION 'Booking date required'; END IF;
 base:=public.berry_daily_rate(p_periods,p_fallback,p_hour);
 IF jsonb_typeof(p_rules) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid advanced pricing rules'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rules) LOOP
  IF jsonb_typeof(r->'start') IS DISTINCT FROM 'number' OR jsonb_typeof(r->'end') IS DISTINCT FROM 'number' OR jsonb_typeof(r->'rate') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid special rate'; END IF;
  IF (r->>'start')::numeric<>trunc((r->>'start')::numeric) OR (r->>'end')::numeric<>trunc((r->>'end')::numeric) THEN RAISE EXCEPTION 'Invalid fractional hour'; END IF;
  lo:=(r->>'start')::integer; hi:=(r->>'end')::integer; rate:=(r->>'rate')::numeric;
  IF lo<0 OR hi>23 OR lo>=hi OR rate::text IN ('NaN','Infinity','-Infinity') OR rate<=0 OR rate>1666666666.66 OR rate<>round(rate,2) THEN RAISE EXCEPTION 'Invalid special rate'; END IF;
  kind:=r->>'kind';
  CASE kind
   WHEN 'weekly' THEN
    IF jsonb_typeof(r->'days') IS DISTINCT FROM 'array' OR jsonb_array_length(r->'days')=0 THEN RAISE EXCEPTION 'Applicable days required'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'days') d WHERE d NOT IN ('1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb,'5'::jsonb,'6'::jsonb,'7'::jsonb)) THEN RAISE EXCEPTION 'Invalid weekday'; END IF;
    applies:=(r->'days') @> jsonb_build_array(extract(isodow FROM p_date)::integer); priority:=2;
   WHEN 'date' THEN
    IF r->>'date' IS NULL OR NOT isfinite((r->>'date')::date) THEN RAISE EXCEPTION 'Applicable date required'; END IF;
    applies:=p_date=(r->>'date')::date; priority:=3;
   WHEN 'future' THEN
    IF r->>'date' IS NULL OR NOT isfinite((r->>'date')::date) THEN RAISE EXCEPTION 'Effective date required'; END IF;
    applies:=p_date>=(r->>'date')::date; priority:=1;
   ELSE RAISE EXCEPTION 'Invalid pricing rule type';
  END CASE;
  IF applies AND p_hour>=lo AND p_hour<hi THEN
   IF priority>best THEN best:=priority; result:=rate; tied:=false;
   ELSIF priority=best THEN tied:=true;
   END IF;
  END IF;
 END LOOP;
 IF tied THEN RAISE EXCEPTION 'Conflicting special rates'; END IF;
 RETURN coalesce(result,base);
END $$;
REVOKE ALL ON FUNCTION public.berry_date_rate(jsonb,numeric,jsonb,date,integer) FROM PUBLIC, anon, authenticated;
-- Proposed precedence: specific date > weekly > future > regular.
-- Same-priority overlapping rules fail closed. Validate before saving.

-- Validate the entire rule set, including conflicts masked by higher-priority rules.
CREATE OR REPLACE FUNCTION public.berry_validate_advanced_rates(p_rules jsonb,p_open integer,p_close integer)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $$
DECLARE r jsonb; s jsonb; i bigint; j bigint; k text; d date;
BEGIN
 IF p_open IS NULL OR p_close IS NULL OR p_open<0 OR p_close>23 OR p_open>=p_close THEN RAISE EXCEPTION 'Invalid operating hours'; END IF;
 IF jsonb_typeof(p_rules) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid special rates'; END IF;
 IF jsonb_array_length(p_rules)>100 THEN RAISE EXCEPTION 'Too many special rates'; END IF;
 FOR r,i IN SELECT value,ordinality FROM jsonb_array_elements(p_rules) WITH ORDINALITY LOOP
  -- Resolver validates all rule fields even when the rule does not apply.
  PERFORM public.berry_date_rate(NULL,1,jsonb_build_array(r),DATE '2000-01-01',p_open);
  IF (r->>'start')::integer<p_open OR (r->>'end')::integer>p_close THEN RAISE EXCEPTION 'Special rate outside operating hours'; END IF;
  k:=r->>'kind';
  FOR s,j IN SELECT value,ordinality FROM jsonb_array_elements(p_rules) WITH ORDINALITY LOOP
   IF j>=i OR s->>'kind' IS DISTINCT FROM k THEN CONTINUE; END IF;
   IF (r->>'start')::integer >= (s->>'end')::integer OR (s->>'start')::integer >= (r->>'end')::integer THEN CONTINUE; END IF;
   IF k='future' OR (k='date' AND (r->>'date')::date=(s->>'date')::date) OR (k='weekly' AND EXISTS(SELECT 1 FROM jsonb_array_elements(r->'days') x JOIN jsonb_array_elements(s->'days') y ON x.value=y.value)) THEN
    RAISE EXCEPTION 'Overlapping special rates';
   END IF;
  END LOOP;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.berry_validate_advanced_rates(jsonb,integer,integer) FROM PUBLIC, anon, authenticated;


-- Source: court-activation 0118f0daf3c693a6c798587ad4d80027f7411477
-- STAGED ONLY. Apply before pricing validators in coordinated release.

LOCK TABLE public.courts IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.courts WHERE name='Court 1')<>1 THEN
  RAISE EXCEPTION 'Expected exactly one primary court';
 END IF;
 IF EXISTS (SELECT name FROM public.courts GROUP BY name HAVING count(*)>1) THEN
  RAISE EXCEPTION 'Duplicate court names require reconciliation';
 END IF;
 -- Initialize the primary court only on first installation, never on rerun.
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='courts' AND column_name='booking_enabled') THEN
  ALTER TABLE public.courts ADD COLUMN booking_enabled boolean NOT NULL DEFAULT false;
  UPDATE public.courts SET booking_enabled=true WHERE name='Court 1';
 END IF;
END $$;
-- Expansion courts remain disabled. Availability is independent of maintenance.
INSERT INTO public.courts(name,status,hours_start,hours_end,hourly_rate,rate_editing_enabled,booking_enabled)
SELECT 'Court '||n,'active','05:00'::time,'23:00'::time,200,false,false
FROM generate_series(2,5) n
WHERE NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.name='Court '||n);
-- Do not expose activation until all customer and admin paths enforce the flag.


-- Source: court-activation-guard eb19aa233291e65b8121aa679afb650f8592cedb
-- STAGED ONLY. Install after pricing columns and validation functions.
-- Release gate intentionally denies new activations until all booking paths are verified.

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


-- Source: rate-edit-guard d9ae1a7ee4c44c5271dbda1794fd09d256551890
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


-- Source: pricing-snapshot 8aa782745c55c5c3799697b1ceb6c034e442f92c
-- Staged only: additive pricing snapshot storage. No rate activation.
ALTER TABLE public.berry_manual_payments ADD COLUMN IF NOT EXISTS slot_price_snapshot jsonb;
ALTER TABLE public.berry_manual_payments ADD CONSTRAINT berry_manual_slot_snapshot_shape CHECK (slot_price_snapshot IS NULL OR jsonb_typeof(slot_price_snapshot) = 'object');
-- Existing payments retain NULL and their historical flat-rate allocation.
-- Populate and validate snapshots in authorized checkout RPC before enabling mixed rates.

-- Enforce exact snapshot coverage and amount at the database boundary.
CREATE OR REPLACE FUNCTION public.berry_check_manual_slot_snapshot() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE h integer; v numeric; total numeric:=0;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.slot_price_snapshot IS NOT NULL AND (NEW.slot_price_snapshot IS DISTINCT FROM OLD.slot_price_snapshot OR NEW.hours IS DISTINCT FROM OLD.hours OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW.processing_fee IS DISTINCT FROM OLD.processing_fee) THEN RAISE EXCEPTION 'Quoted slot prices are immutable'; END IF;
 END IF;
 IF NEW.slot_price_snapshot IS NULL THEN RETURN NEW; END IF;
 IF jsonb_typeof(NEW.slot_price_snapshot) IS DISTINCT FROM 'object' OR NEW.hours IS NULL OR cardinality(NEW.hours) NOT BETWEEN 1 AND 3 OR array_position(NEW.hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(NEW.hours) x) <> cardinality(NEW.hours) THEN RAISE EXCEPTION 'Invalid slot snapshot'; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(NEW.slot_price_snapshot))<>cardinality(NEW.hours) THEN RAISE EXCEPTION 'Incomplete slot snapshot'; END IF;
 FOREACH h IN ARRAY NEW.hours LOOP
  IF h IS NULL OR jsonb_typeof(NEW.slot_price_snapshot->h::text) IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Missing quoted slot price'; END IF;
  v:=(NEW.slot_price_snapshot->>h::text)::numeric;
  IF v::text IN ('NaN','Infinity','-Infinity') OR v<=0 OR v<>round(v,2) THEN RAISE EXCEPTION 'Invalid quoted slot price'; END IF;
  total:=total+v;
 END LOOP;
 IF total IS DISTINCT FROM NEW.amount-NEW.processing_fee THEN RAISE EXCEPTION 'Quoted slot total mismatch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER berry_manual_slot_snapshot_guard BEFORE INSERT OR UPDATE ON public.berry_manual_payments FOR EACH ROW EXECUTE FUNCTION public.berry_check_manual_slot_snapshot();


-- Source: booking-validator fe5b172a029d34d244c65719691f753ef0409cb2
-- Staged only; activate together with slot snapshot and all payment paths.
CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h integer; st time; en time; base numeric;
BEGIN
 IF p_court IS NULL OR p_date IS NULL OR p_hours IS NULL OR cardinality(p_hours) NOT BETWEEN 1 AND 3 OR array_position(p_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_hours) x) <> cardinality(p_hours) THEN RAISE EXCEPTION 'Select one to three distinct hourly slots'; END IF;
 IF p_method IS DISTINCT FROM 'balance' THEN RAISE EXCEPTION 'Use configured payment channel checkout'; END IF;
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
 RETURN base;
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_validate_booking(p_court uuid, p_date date, p_hours integer[], p_method text, p_admin_view boolean)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h integer; st time; en time; base numeric;
BEGIN
 IF p_court IS NULL OR p_date IS NULL OR p_hours IS NULL OR cardinality(p_hours) NOT BETWEEN 1 AND 3 OR array_position(p_hours,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_hours) x) <> cardinality(p_hours) THEN RAISE EXCEPTION 'Select one to three distinct hourly slots'; END IF;
 IF p_method IS DISTINCT FROM 'balance' THEN RAISE EXCEPTION 'Use configured payment channel checkout'; END IF;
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
 base:=(SELECT sum(public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,x.h)) FROM public.courts c CROSS JOIN unnest(p_hours) AS x(h) WHERE c.id=p_court); RETURN base;
END;$function$;

-- Preserve existing reschedule authorization and add facility/court gates.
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
 PERFORM 1 FROM public.courts WHERE name='Court 1' AND (status='active' OR (trusted_move AND status='maintenance_booking')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Facility unavailable'; END IF;
 PERFORM 1 FROM public.courts WHERE id=NEW.court_id AND booking_enabled IS TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Court unavailable'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id=NEW.court_id AND (c.status='active' OR (trusted_move AND c.status='maintenance_booking')) AND NEW.start_time>=c.hours_start AND NEW.end_time<=c.hours_end) THEN RAISE EXCEPTION 'Court unavailable or outside operating hours'; END IF;
 IF EXISTS (SELECT 1 FROM public.closures c WHERE (c.court_id=NEW.court_id OR c.court_id IS NULL) AND ((c.type='recurring_weekly' AND lower(c.day_of_week)=lower(to_char(NEW.slot_date,'FMDay'))) OR (NEW.slot_date BETWEEN c.start_date AND coalesce(c.end_date,c.start_date) AND (c.type IS DISTINCT FROM 'partial_time' OR c.start_time IS NULL OR c.end_time IS NULL OR (NEW.start_time<c.end_time AND NEW.end_time>c.start_time))))) THEN RAISE EXCEPTION 'Court closed at selected time'; END IF;
 IF NEW.slot_date > ((now() AT TIME ZONE 'Asia/Manila')::date + make_interval(months => coalesce((SELECT advance_booking_months FROM public.berry_booking_settings WHERE id=1),3)))::date THEN RAISE EXCEPTION 'Date exceeds advance booking limit'; END IF;
 NEW.reminder_sent := false;
 RETURN NEW;
END; $function$
;


-- Source: balance-walkin-prices 9dba2e473f587b524119fda5cd07eaa5c508d2d4
-- Staged only. Requires rate locking and legacy entry-point audit before activation.
CREATE OR REPLACE FUNCTION public.berry_admin_walkin_multi_quoted(p_court uuid, p_date date, p_hour integer, p_duration integer, p_name text, p_phone text, p_expected numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b uuid; amount numeric; hours integer[];
BEGIN
IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
IF p_name IS NULL OR btrim(p_name)='' THEN RAISE EXCEPTION 'Guest name required'; END IF;
IF p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 3 OR p_hour IS NULL OR p_hour NOT BETWEEN 0 AND 22 OR p_hour+p_duration>23 THEN RAISE EXCEPTION 'Invalid duration or start hour'; END IF;
SELECT array_agg(h ORDER BY h) INTO hours FROM generate_series(p_hour,p_hour+p_duration-1) h;
PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
amount:=public.berry_validate_booking(p_court,p_date,hours,'balance');
IF p_expected IS DISTINCT FROM amount THEN RAISE EXCEPTION 'Payment price changed'; END IF;
INSERT INTO public.bookings(user_id,guest_name,guest_phone,total_amount,payment_method,payment_status) VALUES(NULL,btrim(p_name),p_phone,amount,'cash','paid') RETURNING id INTO b;
INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT b,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(hours) h;
RETURN b;
END; $function$;

CREATE OR REPLACE FUNCTION public.berry_pay_balance_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean, p_expected numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view); IF p_expected IS DISTINCT FROM v_amount THEN RAISE EXCEPTION 'Payment price changed'; END IF; IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$;
-- Legacy unquoted multi-slot callers must not allocate mixed prices by averaging.
CREATE OR REPLACE FUNCTION public.berry_admin_walkin_multi(p_court uuid,p_date date,p_hour integer,p_duration integer,p_name text,p_phone text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE b uuid; amount numeric; hours integer[];
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_name IS NULL OR btrim(p_name)='' THEN RAISE EXCEPTION 'Guest name required'; END IF;
 IF p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 3 OR p_hour IS NULL OR p_hour NOT BETWEEN 0 AND 22 OR p_hour+p_duration>23 THEN RAISE EXCEPTION 'Invalid duration or start hour'; END IF;
 SELECT array_agg(h ORDER BY h) INTO hours FROM generate_series(p_hour,p_hour+p_duration-1) h;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 amount:=public.berry_validate_booking(p_court,p_date,hours,'balance');
 IF EXISTS(SELECT 1 FROM public.courts WHERE id=p_court AND (daily_rate_periods IS NOT NULL OR advanced_rate_rules <> '[]'::jsonb)) THEN RAISE EXCEPTION 'Refresh booking interface for current pricing'; END IF;
 RETURN public.berry_admin_walkin_multi_quoted(p_court,p_date,p_hour,p_duration,p_name,p_phone,amount);
END $$;

-- Preserve legacy service-only entry points with exact per-slot allocation.
CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_admin_view boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view); IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$;

CREATE OR REPLACE FUNCTION public.berry_pay_balance(p_user uuid, p_court uuid, p_date date, p_hours integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_balance numeric; v_amount numeric; v_booking uuid;
BEGIN
 PERFORM 1 FROM public.berry_booking_settings WHERE id=1 AND mode in ('automatic','manual_approval') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Balance booking unavailable'; END IF;
 SELECT balance INTO v_balance FROM public.users WHERE id=p_user FOR UPDATE; IF NOT FOUND OR v_balance IS NULL OR v_balance::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid account balance'; END IF;
 PERFORM public.berry_assert_customer_booking(p_user,true); PERFORM pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance'); IF v_balance<v_amount THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
 INSERT INTO public.bookings(user_id,total_amount,payment_method,payment_status) VALUES(p_user,v_amount,'balance','paid') RETURNING id INTO v_booking;
 INSERT INTO public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) SELECT v_booking,p_court,p_date,make_time(h,0,0),make_time(h+1,0,0),(SELECT public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h) FROM public.courts c WHERE c.id=p_court),'booked' FROM unnest(p_hours) h ORDER BY h;
 UPDATE public.users SET balance=v_balance-v_amount WHERE id=p_user; INSERT INTO public.balance_transactions(user_id,amount,type,description) VALUES(p_user,-v_amount,'booking_payment','Booking on '||p_date::text);
 RETURN jsonb_build_object('success',true,'bookingId',v_booking,'newBalance',v_balance-v_amount);
END;$function$;

REVOKE ALL ON FUNCTION public.berry_pay_balance(uuid,uuid,date,integer[],boolean), public.berry_pay_balance(uuid,uuid,date,integer[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_pay_balance(uuid,uuid,date,integer[],boolean), public.berry_pay_balance(uuid,uuid,date,integer[]) TO service_role;

-- Preserve verified live service-only authorization for quoted balance checkout.
REVOKE ALL ON FUNCTION public.berry_pay_balance_quoted(uuid,uuid,date,integer[],boolean,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_pay_balance_quoted(uuid,uuid,date,integer[],boolean,numeric) TO service_role;


-- Source: manual-payment-snapshots 36e91bd6d0e1aac22a4fd1fc49d7a24cbc5de54a
-- Staged only. Requires atomic rate configuration locking and snapshot sum/coverage validation before activation.
CREATE OR REPLACE FUNCTION public.berry_review_manual_payment(p_admin uuid, p_id uuid, p_confirm boolean, p_received numeric, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v public.berry_manual_payments%rowtype; v_booking uuid; v_count integer;
begin
 if p_admin is null or not public.is_admin(p_admin) then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_confirm is null then raise exception 'Decision required'; end if;
 select * into v from public.berry_manual_payments where id=p_id;
 if not found then raise exception 'Reservation not found'; end if;
 perform 1 from public.users where id=v.user_id for update;
 perform pg_advisory_xact_lock(hashtextextended(v.court_id::text||':'||v.slot_date::text,0));
 select * into v from public.berry_manual_payments where id=p_id for update;
 if p_confirm and v.status='confirmed' then return jsonb_build_object('success',true,'bookingId',v.booking_id,'status',v.status); end if;
 if not p_confirm and v.status='rejected' then return jsonb_build_object('success',true,'status',v.status); end if;
 if v.status<>'awaiting_verification' then raise exception 'Reservation not awaiting verification'; end if;
 if not p_confirm and (p_reason is null or char_length(btrim(p_reason)) not between 3 and 1000) then raise exception 'Rejection reason required'; end if;
 if p_confirm and p_received is distinct from v.amount then raise exception 'Received amount must match reservation amount'; end if;
 select count(*) into v_count from public.berry_reservation_holds where group_id=v.hold_group_id and user_id=v.user_id and court_id=v.court_id and slot_date=v.slot_date and state='payment_pending' and intent_id is null and start_time=any(array(select make_time(h,0,0) from unnest(v.hours) h));
 if v_count<>cardinality(v.hours) or (select count(*) from public.berry_reservation_holds where group_id=v.hold_group_id and state in ('held','payment_pending'))<>v_count then raise exception 'Reservation hold mismatch'; end if;
 if p_confirm then
 update public.berry_reservation_holds set state='confirmed' where group_id=v.hold_group_id and state='payment_pending';
 insert into public.bookings(user_id,total_amount,payment_method,payment_status) values(v.user_id,v.amount,'manual','paid') returning id into v_booking;
 insert into public.booking_slots(booking_id,court_id,slot_date,start_time,end_time,price,status) select v_booking,v.court_id,v.slot_date,make_time(h,0,0),make_time(h+1,0,0),CASE WHEN v.slot_price_snapshot IS NULL THEN v.rental_amount/cardinality(v.hours) ELSE (v.slot_price_snapshot->>h::text)::numeric END,'booked' from unnest(v.hours) h order by h;
 update public.berry_manual_payments set status='confirmed',booking_id=v_booking,reviewed_by=p_admin,reviewed_at=clock_timestamp() where id=p_id;
 return jsonb_build_object('success',true,'bookingId',v_booking,'status','confirmed');
 else
 update public.berry_reservation_holds set state='released' where group_id=v.hold_group_id and state='payment_pending';
 update public.berry_manual_payments set status='rejected',rejection_reason=btrim(p_reason),reviewed_by=p_admin,reviewed_at=clock_timestamp() where id=p_id;
 return jsonb_build_object('success',true,'status','rejected');
 end if;
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_mode text; v_minutes integer; v_channel public.berry_payment_channels%rowtype; v_amount numeric; v_fee numeric; v_group uuid:=gen_random_uuid(); v_id uuid; v_deadline timestamptz;
begin
 select mode,manual_payment_minutes into v_mode,v_minutes from public.berry_booking_settings where id=1 for share;
 if v_mode is distinct from 'manual_approval' then raise exception 'Manual payment unavailable'; end if;
 perform 1 from public.users where id=p_user for update;
 if not found then raise exception 'Customer required'; end if;
 PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance');
 select * into v_channel from public.berry_payment_channels where id=p_channel and enabled for share;
 if not found then raise exception 'Payment method unavailable'; end if;
 IF v_channel.fee_type IS NULL OR v_channel.fee_type NOT IN ('none','fixed','percentage') OR v_channel.fee_value IS NULL OR v_channel.fee_value::text IN ('NaN','Infinity','-Infinity') OR v_channel.fee_value<0 OR v_channel.fee_value<>round(v_channel.fee_value,2) OR (v_channel.fee_type='none' AND v_channel.fee_value<>0) OR (v_channel.fee_type='fixed' AND v_channel.fee_value>900) OR (v_channel.fee_type='percentage' AND v_channel.fee_value>100) THEN RAISE EXCEPTION 'Invalid configured processing fee'; END IF;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end;
 if p_expected is null or p_expected<>v_amount+v_fee then raise exception 'Payment price changed'; end if;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h;
 if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline,slot_price_snapshot) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline,(SELECT jsonb_object_agg(h::text,public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h)) FROM public.courts c CROSS JOIN unnest(p_hours) h WHERE c.id=p_court)) returning id into v_id;
 return v_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.berry_start_manual_payment_quoted(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid, p_expected numeric, p_admin_view boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_mode text; v_minutes integer; v_channel public.berry_payment_channels%rowtype; v_amount numeric; v_fee numeric; v_group uuid:=gen_random_uuid(); v_id uuid; v_deadline timestamptz;
begin
 select mode,manual_payment_minutes into v_mode,v_minutes from public.berry_booking_settings where id=1 for share; if v_mode is distinct from 'manual_approval' then raise exception 'Manual payment unavailable'; end if;
 perform 1 from public.users where id=p_user for update; if not found then raise exception 'Customer required'; end if; PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0)); v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance',p_admin_view);
 select * into v_channel from public.berry_payment_channels where id=p_channel and enabled for share; if not found then raise exception 'Payment method unavailable'; end if;
 IF v_channel.fee_type IS NULL OR v_channel.fee_type NOT IN ('none','fixed','percentage') OR v_channel.fee_value IS NULL OR v_channel.fee_value::text IN ('NaN','Infinity','-Infinity') OR v_channel.fee_value<0 OR v_channel.fee_value<>round(v_channel.fee_value,2) OR (v_channel.fee_type='none' AND v_channel.fee_value<>0) OR (v_channel.fee_type='fixed' AND v_channel.fee_value>900) OR (v_channel.fee_type='percentage' AND v_channel.fee_value>100) THEN RAISE EXCEPTION 'Invalid configured processing fee'; END IF;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end; if p_expected is null or p_expected<>v_amount+v_fee then raise exception 'Payment price changed'; end if;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h; if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline,slot_price_snapshot) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline,(SELECT jsonb_object_agg(h::text,public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h)) FROM public.courts c CROSS JOIN unnest(p_hours) h WHERE c.id=p_court)) returning id into v_id; return v_id;
end;$function$;
-- Legacy service-only checkout must also preserve exact slot snapshots.
CREATE OR REPLACE FUNCTION public.berry_start_manual_payment(p_user uuid, p_court uuid, p_date date, p_hours integer[], p_channel uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_mode text; v_minutes integer; v_channel public.berry_payment_channels%rowtype; v_amount numeric; v_fee numeric; v_group uuid:=gen_random_uuid(); v_id uuid; v_deadline timestamptz;
begin
 select mode,manual_payment_minutes into v_mode,v_minutes from public.berry_booking_settings where id=1 for share;
 if v_mode is distinct from 'manual_approval' then raise exception 'Manual payment unavailable'; end if;
 perform 1 from public.users where id=p_user for update;
 if not found then raise exception 'Customer required'; end if;
 PERFORM public.berry_assert_customer_booking(p_user,false);
 perform pg_advisory_xact_lock(hashtextextended(p_court::text||':'||p_date::text,0));
 v_amount:=public.berry_validate_booking(p_court,p_date,p_hours,'balance');
 select * into v_channel from public.berry_payment_channels where id=p_channel and enabled for share;
 if not found then raise exception 'Payment method unavailable'; end if;
 IF v_channel.fee_type IS NULL OR v_channel.fee_type NOT IN ('none','fixed','percentage') OR v_channel.fee_value IS NULL OR v_channel.fee_value::text IN ('NaN','Infinity','-Infinity') OR v_channel.fee_value<0 OR v_channel.fee_value<>round(v_channel.fee_value,2) OR (v_channel.fee_type='none' AND v_channel.fee_value<>0) OR (v_channel.fee_type='fixed' AND v_channel.fee_value>900) OR (v_channel.fee_type='percentage' AND v_channel.fee_value>100) THEN RAISE EXCEPTION 'Invalid configured processing fee'; END IF;
 v_fee:=case v_channel.fee_type when 'fixed' then v_channel.fee_value when 'percentage' then round(v_amount*v_channel.fee_value/100,2) else 0 end;
 update public.berry_reservation_holds set state='released' where court_id=p_court and slot_date=p_date and state='held' and intent_id is null and expires_at<=clock_timestamp();
 if exists(select 1 from public.berry_reservation_holds where user_id=p_user and (state='payment_pending' or (state='held' and (intent_id is not null or expires_at>clock_timestamp())))) then raise exception 'Existing active reservation hold'; end if;
 select least(clock_timestamp()+make_interval(mins=>v_minutes),min((p_date+make_time(h,0,0)) at time zone 'Asia/Manila')) into v_deadline from unnest(p_hours) h;
 if v_deadline<=clock_timestamp() then raise exception 'Slot is in the past'; end if;
 insert into public.berry_reservation_holds(user_id,court_id,slot_date,start_time,expires_at,group_id) select p_user,p_court,p_date,make_time(h,0,0),v_deadline,v_group from unnest(p_hours) h order by h;
 insert into public.berry_manual_payments(user_id,court_id,slot_date,hours,hold_group_id,channel_id,payment_details,amount,processing_fee,payment_deadline,slot_price_snapshot) values(p_user,p_court,p_date,p_hours,v_group,p_channel,jsonb_build_object('label',v_channel.label,'kind',v_channel.kind,'accountName',v_channel.account_name,'accountNumber',v_channel.account_number,'instructions',v_channel.instructions,'qrPath',v_channel.qr_path),v_amount+v_fee,v_fee,v_deadline,(SELECT jsonb_object_agg(h::text,public.berry_date_rate(c.daily_rate_periods,c.hourly_rate,c.advanced_rate_rules,p_date,h)) FROM public.courts c CROSS JOIN unnest(p_hours) h WHERE c.id=p_court)) returning id into v_id;
 return v_id;
end; $function$;


REVOKE ALL ON FUNCTION public.berry_start_manual_payment(uuid,uuid,date,integer[],uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_start_manual_payment(uuid,uuid,date,integer[],uuid) TO service_role;

-- Explicit service-only boundary for caller-supplied user/admin identities.
REVOKE ALL ON FUNCTION public.berry_review_manual_payment(uuid,uuid,boolean,numeric,text), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.berry_review_manual_payment(uuid,uuid,boolean,numeric,text), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric), public.berry_start_manual_payment_quoted(uuid,uuid,date,integer[],uuid,numeric,boolean) TO service_role;


COMMIT;
