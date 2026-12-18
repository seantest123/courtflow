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
