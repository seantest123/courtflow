begin;
set local lock_timeout='5s';
alter table public.courts add constraint berry_court_operating_hours check (hours_start < hours_end and hours_end <= time '23:00' and hours_end-hours_start >= interval '1 hour');
commit;
