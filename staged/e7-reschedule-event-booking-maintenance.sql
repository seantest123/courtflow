CREATE OR REPLACE FUNCTION public.berry_event_reschedule(p_event uuid, p_new_date date, p_new_start time without time zone, p_new_end time without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid:=auth.uid();
  e public.berry_events%rowtype;
  rr record;
  v_notice timestamptz:=clock_timestamp();
  v_deadline timestamptz;
  v_reschedule uuid;
  v_version integer;
  v_new_start_at timestamptz;
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  select * into e
  from public.berry_events
  where id=p_event
  for update;

  if not found or e.status<>'published' then
    raise exception 'Published event required';
  end if;

  if exists(
    select 1
    from public.berry_event_reschedule_responses p
    join public.berry_event_reschedules s on s.id=p.reschedule_id
    where s.event_id=e.id and p.response is null
  ) then
    raise exception 'Previous reschedule responses pending';
  end if;

  if p_new_end<=p_new_start then
    raise exception 'Invalid new schedule';
  end if;

  v_new_start_at:=((p_new_date+p_new_start) at time zone 'Asia/Manila');

  if v_new_start_at<=v_notice then
    raise exception 'New event start is too soon';
  end if;

  if e.reserve_court then
    if e.closure_id is null then
      raise exception 'Reserved event closure missing';
    end if;

    if extract(minute from p_new_start)<>0
       or extract(second from p_new_start)<>0
       or extract(minute from p_new_end)<>0
       or extract(second from p_new_end)<>0 then
      raise exception 'Court events must align with hourly slots';
    end if;

    perform pg_advisory_xact_lock(
      hashtextextended(e.court_id::text||':'||p_new_date::text,0)
    );

    if not exists(
      select 1
      from public.courts c
      where c.id=e.court_id
        and c.status in ('active','maintenance_booking')
        and p_new_start>=c.hours_start
        and p_new_end<=c.hours_end
    ) then
      raise exception 'Court unavailable';
    end if;

    if exists(
      select 1
      from public.booking_slots s
      where s.court_id=e.court_id
        and s.slot_date=p_new_date
        and s.status='booked'
        and s.start_time<p_new_end
        and s.end_time>p_new_start
    ) then
      raise exception 'Existing court reservation';
    end if;

    if exists(
      select 1
      from public.berry_reservation_holds h
      where h.court_id=e.court_id
        and h.slot_date=p_new_date
        and h.start_time<p_new_end
        and h.start_time+interval '1 hour'>p_new_start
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
      where c.id<>e.closure_id
        and (c.court_id=e.court_id or c.court_id is null)
        and (
          (c.type='recurring_weekly' and lower(c.day_of_week)=lower(to_char(p_new_date,'FMDay')))
          or
          (
            p_new_date between c.start_date and coalesce(c.end_date,c.start_date)
            and (
              c.type is distinct from 'partial_time'
              or c.start_time is null
              or c.end_time is null
              or (p_new_start<c.end_time and p_new_end>c.start_time)
            )
          )
        )
    ) then
      raise exception 'Existing court closure';
    end if;

    update public.closures
    set start_date=p_new_date,
        end_date=p_new_date,
        start_time=p_new_start,
        end_time=p_new_end
    where id=e.closure_id;

    if not found then
      raise exception 'Reserved event closure missing';
    end if;
  end if;

  v_deadline:=least(v_notice+interval '72 hours',v_new_start_at);
  v_version:=e.schedule_version+1;

  insert into public.berry_event_reschedules(
    event_id,version,old_date,old_start,old_end,
    new_date,new_start,new_end,notified_at,response_deadline,created_by
  )
  values(
    e.id,v_version,e.event_date,e.start_time,e.end_time,
    p_new_date,p_new_start,p_new_end,v_notice,v_deadline,a
  )
  returning id into v_reschedule;

  for rr in
    select *
    from public.berry_event_registrations
    where event_id=e.id
      and state in ('confirmed','admin_unpaid')
    for update
  loop
    insert into public.berry_event_reschedule_responses(
      reschedule_id,registration_id,user_id
    )
    values(
      v_reschedule,rr.id,rr.user_id
    );

    if rr.user_id is not null then
      insert into public.berry_event_notifications(
        user_id,event_id,registration_id,reschedule_id,
        kind,channel,payload,dedupe_key
      )
      values
        (
          rr.user_id,e.id,rr.id,v_reschedule,'rescheduled','profile',
          jsonb_build_object(
            'old_date',e.event_date,'old_start',e.start_time,'old_end',e.end_time,
            'new_date',p_new_date,'new_start',p_new_start,'new_end',p_new_end,
            'deadline',v_deadline
          ),
          'reschedule:'||v_reschedule||':'||rr.id||':profile'
        ),
        (
          rr.user_id,e.id,rr.id,v_reschedule,'rescheduled','email',
          jsonb_build_object(
            'old_date',e.event_date,'old_start',e.start_time,'old_end',e.end_time,
            'new_date',p_new_date,'new_start',p_new_start,'new_end',p_new_end,
            'deadline',v_deadline
          ),
          'reschedule:'||v_reschedule||':'||rr.id||':email'
        )
      on conflict(dedupe_key) do nothing;
    else
      insert into public.berry_event_notifications(
        recipient_contact,event_id,registration_id,reschedule_id,
        kind,channel,payload,dedupe_key
      )
      values(
        rr.guest_contact,e.id,rr.id,v_reschedule,'rescheduled','manual',
        jsonb_build_object(
          'old_date',e.event_date,'old_start',e.start_time,'old_end',e.end_time,
          'new_date',p_new_date,'new_start',p_new_start,'new_end',p_new_end,
          'deadline',v_deadline
        ),
        'reschedule:'||v_reschedule||':'||rr.id||':manual'
      )
      on conflict(dedupe_key) do nothing;
    end if;
  end loop;

  update public.berry_events
  set event_date=p_new_date,
      start_time=p_new_start,
      end_time=p_new_end,
      schedule_version=v_version,
      registration_deadline=
        case
          when e.registration_deadline is null then null
          else least(e.registration_deadline,v_new_start_at)
        end
  where id=e.id;
end $function$
