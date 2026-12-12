alter table public.booking_slots add constraint berry_hourly_booking_slot check (extract(minute from start_time)=0 and extract(second from start_time)=0 and end_time-start_time=interval '1 hour');
alter table public.berry_reservation_holds add constraint berry_hourly_hold check (extract(minute from start_time)=0 and extract(second from start_time)=0 and start_time<time '23:00');
-- Rollback: alter table public.booking_slots drop constraint berry_hourly_booking_slot;
-- alter table public.berry_reservation_holds drop constraint berry_hourly_hold;
