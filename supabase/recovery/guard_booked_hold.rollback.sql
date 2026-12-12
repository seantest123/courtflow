-- EMERGENCY ONLY: removes integrity protection. Requires explicit approval.
-- Never run automatically. Verify affected workflows and reapply original migration after correction.
begin;
set local lock_timeout='5s';
drop trigger berry_guard_booked_hold on public.berry_reservation_holds;
drop function public.berry_guard_booked_hold();
commit;
