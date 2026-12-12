-- MANUAL EMERGENCY ONLY. Requires explicit approval. Removes safeguards.
-- Dry run in isolated database first. Never run as a normal migration.
begin;
set local lock_timeout='5s';
drop trigger berry_guard_booked_hold on public.berry_reservation_holds;
drop function public.berry_guard_booked_hold();
commit;
