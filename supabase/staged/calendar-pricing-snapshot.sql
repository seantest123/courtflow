-- Staged only: additive pricing snapshot storage. No rate activation.
ALTER TABLE public.berry_manual_payments ADD COLUMN IF NOT EXISTS slot_price_snapshot jsonb;
ALTER TABLE public.berry_manual_payments ADD CONSTRAINT berry_manual_slot_snapshot_shape CHECK (slot_price_snapshot IS NULL OR jsonb_typeof(slot_price_snapshot) = 'object');
-- Existing payments retain NULL and their historical flat-rate allocation.
-- Populate and validate snapshots in authorized checkout RPC before enabling mixed rates.
