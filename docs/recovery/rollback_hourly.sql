-- MANUAL EMERGENCY ONLY. Requires explicit approval. Removes safeguards.
-- Dry run in isolated database first. Never run as a normal migration.
begin;
set local lock_timeout='5s';
alter table public.booking_slots drop constraint berry_hourly_booking_slot;
alter table public.berry_reservation_holds drop constraint berry_hourly_hold;
commit;
