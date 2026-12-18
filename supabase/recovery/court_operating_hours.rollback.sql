begin;
set local lock_timeout='5s';
alter table public.courts drop constraint berry_court_operating_hours;
commit;
