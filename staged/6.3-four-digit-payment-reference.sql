-- Approved rule: a transaction reference and receipt remain mandatory.
-- Exactly four ASCII digits, after trimming, are treated as a suffix rather than a unique full reference.
-- STAGED ONLY: activate with explicit shared-database release approval after a quiet preflight.
-- Do not change or delete historical payment records. Admin must independently verify each transfer.
BEGIN;
SET LOCAL lock_timeout = '3s';
LOCK TABLE public.berry_manual_payments IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.courts WHERE status='maintenance_booking')
     OR EXISTS (SELECT 1 FROM public.berry_manual_payments WHERE status IN ('awaiting_payment','awaiting_verification'))
     OR EXISTS (SELECT 1 FROM public.berry_reservation_holds WHERE state='payment_pending' OR (state='held' AND (expires_at>now() OR intent_id IS NOT NULL)))
  THEN RAISE EXCEPTION 'Reference release requires quiet Admin View'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid=to_regclass('public.berry_manual_reference_unique') AND indisunique AND indisvalid)
  THEN RAISE EXCEPTION 'Existing full reference protection missing'; END IF;
END $guard$;
CREATE UNIQUE INDEX berry_manual_full_reference_unique
ON public.berry_manual_payments (channel_id,lower(btrim(transaction_reference)))
WHERE transaction_reference IS NOT NULL
  AND status IN ('awaiting_verification','confirmed')
  AND btrim(transaction_reference) !~ '^[0-9]{4}$';
DROP INDEX public.berry_manual_reference_unique;
ALTER INDEX public.berry_manual_full_reference_unique RENAME TO berry_manual_reference_unique;
COMMIT;
-- Recovery requires explicit approval. Do not recreate the original unique index
-- until repeated four-digit suffix records have been assessed; they are legitimate history.
-- Never delete or rewrite references merely to satisfy the old index.
