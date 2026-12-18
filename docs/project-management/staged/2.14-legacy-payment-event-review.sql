-- Durable receipt only: never creates bookings, credits, refunds or payment transitions.
BEGIN;
CREATE TABLE public.berry_legacy_payment_event_review (
 event_id text PRIMARY KEY CHECK (event_id ~ '^evt_[A-Za-z0-9_-]{1,120}$'),
 livemode boolean NOT NULL,
 event_type text NOT NULL CHECK (length(event_type) BETWEEN 1 AND 100),
 object_id text CHECK (object_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.berry_legacy_payment_event_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.berry_legacy_payment_event_review FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.berry_legacy_payment_event_review TO service_role;
COMMIT;
