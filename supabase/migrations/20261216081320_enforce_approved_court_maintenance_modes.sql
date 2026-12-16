-- Task 3.11: staged only; do not apply to shared DB without explicit approval.
-- Preflight: confirm all clients and automation use the four approved values.
-- Confirm no unexpected existing values:
-- SELECT status,count(*) FROM public.courts GROUP BY status;
-- Test in isolated environment and confirm production compatibility before activation.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.courts ADD CONSTRAINT berry_courts_valid_maintenance_mode
  CHECK (status IN ('active','maintenance_booking','maintenance_full','maintenance_login_only'));
COMMIT;
-- Recovery (only with approval):
-- ALTER TABLE public.courts DROP CONSTRAINT berry_courts_valid_maintenance_mode;
