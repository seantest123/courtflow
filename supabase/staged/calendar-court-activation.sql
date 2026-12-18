-- STAGED ONLY. Apply in coordinated release after all booking paths are audited.
BEGIN;
ALTER TABLE public.courts ADD COLUMN IF NOT EXISTS booking_enabled boolean NOT NULL DEFAULT false;
-- Preserve existing Court 1 maintenance status; this does not reopen it.
UPDATE public.courts SET booking_enabled=true WHERE name='Court 1';
-- Expansion courts remain disabled and in full maintenance until configured.
INSERT INTO public.courts(name,status,hours_start,hours_end,hourly_rate,rate_editing_enabled,booking_enabled)
SELECT 'Court '||n,'maintenance_full','05:00'::time,'23:00'::time,200,false,false
FROM generate_series(2,5) n
WHERE NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.name='Court '||n);
-- Activation must not be exposed until validators, availability and all payment paths
-- enforce booking_enabled, including legacy RPCs. Existing reservations are retained.
COMMIT;
