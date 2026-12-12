-- EMERGENCY ONLY: removes integrity protection. Requires explicit approval.
-- Never run automatically. Verify affected workflows and reapply original migration after correction.
begin;
set local lock_timeout='5s';
alter table public.booking_slots drop constraint berry_hourly_booking_slot;
alter table public.berry_reservation_holds drop constraint berry_hourly_hold;
commit;
