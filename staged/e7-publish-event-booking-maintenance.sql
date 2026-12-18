CREATE OR REPLACE FUNCTION public.berry_publish_event(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e public.berry_events%rowtype;
  v_closure uuid;
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  select * into e from public.berry_events where id=p_id for update;
  if not found or e.status<>'draft' then raise exception 'Draft event required'; end if;

  if ((e.event_date+e.start_time) at time zone 'Asia/Manila')<=clock_timestamp() then
    raise exception 'Event must be in the future';
  end if;

  if e.reserve_court then
    perform pg_advisory_xact_lock(hashtextextended(e.court_id::text||':'||e.event_date::text,0));

    if not exists(
      select 1
      from public.courts c
      where c.id=e.court_id
        and c.status in ('active','maintenance_booking')
        and e.start_time>=c.hours_start
        and e.end_time<=c.hours_end
    ) then
      raise exception 'Court unavailable';
    end if;

    if extract(minute from e.start_time)<>0
       or extract(second from e.start_time)<>0
       or extract(minute from e.end_time)<>0
       or extract(second from e.end_time)<>0 then
      raise exception 'Court events must align with hourly slots';
    end if;

    if exists(
      select 1
      from public.booking_slots s
      where s.court_id=e.court_id
        and s.slot_date=e.event_date
        and s.status='booked'
        and s.start_time<e.end_time
        and s.end_time>e.start_time
    ) then
      raise exception 'Existing court reservation';
    end if;

    if exists(
      select 1
      from public.berry_reservation_holds h
      where h.court_id=e.court_id
        and h.slot_date=e.event_date
        and h.start_time<e.end_time
        and h.start_time+interval '1 hour'>e.start_time
        and (
          h.state='payment_pending'
          or (h.state='held' and (h.expires_at>clock_timestamp() or h.intent_id is not null))
        )
    ) then
      raise exception 'Active payment hold';
    end if;

    if exists(
      select 1
      from public.closures c
      where (c.court_id=e.court_id or c.court_id is null)
        and (
          (c.type='recurring_weekly' and lower(c.day_of_week)=lower(to_char(e.event_date,'FMDay')))
          or
          (
            e.event_date between c.start_date and coalesce(c.end_date,c.start_date)
            and (
              c.type is distinct from 'partial_time'
              or c.start_time is null
              or c.end_time is null
              or (e.start_time<c.end_time and e.end_time>c.start_time)
            )
          )
        )
    ) then
      raise exception 'Existing court closure';
    end if;

    insert into public.closures(
      court_id,type,start_date,end_date,start_time,end_time,reason
    )
    values(
      e.court_id,'partial_time',e.event_date,e.event_date,e.start_time,e.end_time,'Event: '||e.title
    )
    returning id into v_closure;
  end if;

  update public.berry_events
  set status='published',closure_id=v_closure
  where id=p_id;

  return p_id;
end $function$
