-- STAGED ONLY. Apply before pricing validators in coordinated release.
BEGIN;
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
COMMIT;
