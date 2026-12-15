-- STAGED ONLY. Requires compatible production frontend and Edge deployment, explicit shared DB approval.
-- Technical storage limit: NUMERIC(12,2) manual total / 3 hours / max 100% fee.
-- Existing fixed fee <=900 is also safe. Does not unlock rates or change current price.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.courts ADD CONSTRAINT berry_court_rate_storage_range CHECK (hourly_rate <= floor(999999999999::numeric / 6)/100);
COMMIT;
-- Recovery: ALTER TABLE public.courts DROP CONSTRAINT berry_court_rate_storage_range;
