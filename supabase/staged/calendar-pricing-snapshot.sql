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
 IF total IS DISTINCT FROM NEW.amount-NEW.processing_fee OR total IS DISTINCT FROM NEW.rental_amount THEN RAISE EXCEPTION 'Quoted slot total mismatch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER berry_manual_slot_snapshot_guard BEFORE INSERT OR UPDATE ON public.berry_manual_payments FOR EACH ROW EXECUTE FUNCTION public.berry_check_manual_slot_snapshot();
