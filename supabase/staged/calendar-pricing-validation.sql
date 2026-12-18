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
-- Rollback-only acceptance checks; run in development after staged functions installed.
BEGIN;
DO $$
DECLARE p jsonb := '[{"start":5,"end":15,"rate":200},{"start":15,"end":23,"rate":250}]';
BEGIN
 PERFORM public.berry_validate_daily_rate_schedule(p,5,23);
 IF public.berry_daily_rate(p,NULL,14)+public.berry_daily_rate(p,NULL,15)<>450 THEN RAISE EXCEPTION 'Mixed rate assertion failed'; END IF;
 IF public.berry_daily_rate(p,NULL,20)+public.berry_daily_rate(p,NULL,21)+public.berry_daily_rate(p,NULL,22)<>750 THEN RAISE EXCEPTION 'Evening assertion failed'; END IF;
 IF public.berry_daily_rate(NULL,200,5)<>200 THEN RAISE EXCEPTION 'Legacy flat rate assertion failed'; END IF;
 BEGIN
  PERFORM public.berry_validate_daily_rate_schedule('[{"start":5,"end":14,"rate":200},{"start":15,"end":23,"rate":250}]',5,23);
  RAISE EXCEPTION 'Gap accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN
  PERFORM public.berry_validate_daily_rate_schedule('[{"start":5,"end":16,"rate":200},{"start":15,"end":23,"rate":250}]',5,23);
  RAISE EXCEPTION 'Overlap accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
ROLLBACK;
