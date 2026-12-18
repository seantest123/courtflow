-- STAGED ONLY. Use only after explicit approval, current backup/recovery check,
-- compatible production frontend and Edge release, and quiet Admin View preflight.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $guard$ BEGIN
 IF (SELECT count(*) FROM public.courts)<>1 OR NOT EXISTS(SELECT 1 FROM public.courts WHERE status='maintenance_booking' AND hourly_rate=300 AND NOT rate_editing_enabled) OR EXISTS(SELECT 1 FROM public.berry_manual_payments WHERE status IN ('awaiting_payment','awaiting_verification')) OR EXISTS(SELECT 1 FROM public.berry_reservation_holds WHERE state='payment_pending' OR (state='held' AND (expires_at>now() OR intent_id IS NOT NULL))) THEN RAISE EXCEPTION 'Pricing release preflight changed'; END IF;
END $guard$;
ALTER TABLE public.courts ADD CONSTRAINT berry_court_rate_storage_range CHECK (hourly_rate <= floor(999999999999::numeric / 6)/100);
ALTER TABLE public.courts DROP CONSTRAINT berry_rate_activation_gate, DROP CONSTRAINT berry_rate_editor_locked;
UPDATE public.courts SET rate_editing_enabled=true WHERE hourly_rate=300 AND NOT rate_editing_enabled;
COMMIT;
-- Use this combined migration OR the separately staged range constraint, not both.
-- Recovery requires explicit approval: keep compatible frontend/Edge if any non-300 quote or booking exists.
-- Do not reapply 300-only lock or change rate automatically after activation; review existing holds and owner-selected rate first.
