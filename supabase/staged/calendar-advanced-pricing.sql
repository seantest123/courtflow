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
