create or replace function public.berry_my_event_registrations()
returns table(
  registration_id uuid,
  event_id uuid,
  event_title text,
  event_date date,
  start_time time,
  end_time time,
  event_status text,
  visibility text,
  registration_mode text,
  registration_access text,
  state text,
  original_amount numeric,
  amount numeric,
  fee_mode text,
  payment_method text,
  expires_at timestamptz,
  submitted_at timestamptz,
  paid_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path=''
as $$
  select
    r.id,
    r.event_id,
    e.title,
    e.event_date,
    e.start_time,
    e.end_time,
    e.status,
    e.visibility,
    e.registration_mode,
    e.registration_access,
    r.state,
    r.original_amount,
    r.amount,
    r.fee_mode,
    r.payment_method,
    r.expires_at,
    r.submitted_at,
    r.paid_at,
    r.withdrawn_at,
    r.created_at
  from public.berry_event_registrations r
  join public.berry_events e on e.id=r.event_id
  where auth.uid() is not null
    and r.user_id=auth.uid()
  order by e.event_date desc,e.start_time desc,r.created_at desc,r.id
$$;

create or replace function public.berry_admin_event_participants(p_event uuid)
returns table(
  registration_id uuid,
  user_id uuid,
  customer_name text,
  customer_email text,
  customer_phone text,
  guest_name text,
  guest_contact text,
  source text,
  state text,
  original_amount numeric,
  amount numeric,
  fee_mode text,
  payment_method text,
  adjustment_reason text,
  expires_at timestamptz,
  submitted_at timestamptz,
  paid_at timestamptz,
  receipt_path text,
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  return query
  select
    r.id,
    r.user_id,
    u.name,
    u.email,
    u.phone,
    r.guest_name,
    r.guest_contact,
    r.source,
    r.state,
    r.original_amount,
    r.amount,
    r.fee_mode,
    r.payment_method,
    r.adjustment_reason,
    r.expires_at,
    r.submitted_at,
    r.paid_at,
    r.receipt_path,
    r.verified_at,
    r.rejection_reason,
    r.created_at
  from public.berry_event_registrations r
  left join public.users u on u.id=r.user_id
  where r.event_id=p_event
  order by r.created_at,r.id;
end $$;

revoke all on function public.berry_my_event_registrations() from public,anon;
revoke all on function public.berry_admin_event_participants(uuid) from public,anon;
grant execute on function public.berry_my_event_registrations() to authenticated;
grant execute on function public.berry_admin_event_participants(uuid) to authenticated;
