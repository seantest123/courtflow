begin;
set local lock_timeout='5s';
alter table public.courts add constraint berry_court_operating_hours check (hours_start < hours_end and hours_end <= time '23:00' and ceil(extract(epoch from hours_start)/3600)+1 <= floor(extract(epoch from hours_end)/3600));
commit;
