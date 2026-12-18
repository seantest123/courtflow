create function public.berry_guard_booked_hold() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not (new.state='payment_pending' or (new.state='held' and (new.expires_at>clock_timestamp() or new.intent_id is not null))) then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.court_id::text||':'||new.slot_date::text,0));
 if exists(select 1 from public.booking_slots s where s.court_id=new.court_id and s.slot_date=new.slot_date and s.status='booked' and s.start_time<new.start_time+interval '1 hour' and s.end_time>new.start_time) then raise exception 'Reservation slot already booked' using errcode='23505'; end if;
 return new;
end $$;
revoke all on function public.berry_guard_booked_hold() from public,anon,authenticated;
create trigger berry_guard_booked_hold before insert or update on public.berry_reservation_holds for each row execute function public.berry_guard_booked_hold();
-- Rollback: drop trigger berry_guard_booked_hold on public.berry_reservation_holds; drop function public.berry_guard_booked_hold();
