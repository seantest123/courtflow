alter table public.berry_events
  add column visibility text not null default 'public',
  add column registration_access text not null default 'disabled',
  add column registration_deadline timestamptz,
  add column schedule_version integer not null default 0,
  add column cancelled_at timestamptz,
  add column cancellation_reason text,
  alter column capacity drop not null,
  alter column capacity set default 10;

alter table public.berry_events
  add constraint berry_events_visibility_v2
    check (visibility in ('public','private','unlisted','hidden')),
  add constraint berry_events_registration_access_v2
    check (registration_access in ('public','invitation','admin_only','disabled')),
  add constraint berry_events_registration_deadline_v2
    check (registration_deadline is null or registration_deadline <= ((event_date+start_time) at time zone 'Asia/Manila')),
  add constraint berry_events_registration_capacity_v2
    check (
      (registration_access='disabled' and capacity is null)
      or
      (registration_access<>'disabled' and capacity is not null and capacity>0 and registration_mode in ('free','paid'))
    ),
  add constraint berry_events_schedule_version_v2 check (schedule_version>=0);

alter policy berry_events_public_read
on public.berry_events
using (visibility='public' and status in ('published','completed'));

drop policy berry_event_poster_published_read on storage.objects;

create policy berry_event_poster_published_read
on storage.objects
for select
to anon,authenticated
using (
  bucket_id='berry-event-posters'
  and exists(
    select 1
    from public.berry_events e
    where e.poster_path=storage.objects.name
      and e.visibility='public'
      and e.status in ('published','completed')
  )
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
  ('berry-event-payment-receipts','berry-event-payment-receipts',false,5242880,array['image/jpeg','image/png','image/webp']),
  ('berry-event-refund-proofs','berry-event-refund-proofs',false,5242880,array['image/jpeg','image/png','image/webp']);

create policy berry_event_receipt_owner_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id='berry-event-payment-receipts'
  and (select auth.uid()) is not null
  and split_part(name,'/',1)=(select auth.uid())::text
);

create policy berry_event_receipt_owner_read
on storage.objects
for select
to authenticated
using (
  bucket_id='berry-event-payment-receipts'
  and split_part(name,'/',1)=(select auth.uid())::text
);

create policy berry_event_receipt_admin_read
on storage.objects
for select
to authenticated
using (
  bucket_id='berry-event-payment-receipts'
  and (select public.is_admin(auth.uid()))
);

create policy berry_event_refund_proof_admin_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id='berry-event-refund-proofs'
  and (select public.is_admin(auth.uid()))
  and split_part(name,'/',1)=(select auth.uid())::text
);

create policy berry_event_refund_proof_admin_read
on storage.objects
for select
to authenticated
using (
  bucket_id='berry-event-refund-proofs'
  and (select public.is_admin(auth.uid()))
);

create table public.berry_event_invites(
  event_id uuid primary key references public.berry_events(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  rotated_at timestamptz
);

alter table public.berry_event_invites enable row level security;
revoke all on public.berry_event_invites from public,anon,authenticated;

create table public.berry_event_registrations(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.berry_events(id) on delete cascade,
  user_id uuid references public.users(id),
  guest_name text,
  guest_contact text,
  source text not null default 'customer' check(source in ('customer','admin')),
  state text not null check(state in ('held','pending_verification','confirmed','admin_unpaid','expired','withdrawn','cancelled','rejected')),
  original_amount numeric(12,2) not null default 0 check(original_amount>=0),
  amount numeric(12,2) not null default 0 check(amount>=0),
  fee_mode text not null default 'standard' check(fee_mode in ('standard','adjusted','waived')),
  payment_method text check(payment_method in ('free','gcash','balance','complimentary','admin_recorded')),
  adjustment_reason text,
  settlement_note text,
  expires_at timestamptz,
  terms_version text,
  terms_accepted_at timestamptz,
  receipt_path text,
  receipt_fingerprint text,
  submitted_at timestamptz,
  paid_at timestamptz,
  verified_at timestamptz,
  verified_by uuid references public.users(id),
  rejection_reason text,
  added_by uuid references public.users(id),
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (user_id is not null and guest_name is null and guest_contact is null)
    or
    (user_id is null and nullif(btrim(guest_name),'') is not null and nullif(btrim(guest_contact),'') is not null)
  )
);

alter table public.berry_event_registrations enable row level security;

create unique index berry_event_active_customer_once
on public.berry_event_registrations(event_id,user_id)
where user_id is not null and state in ('held','pending_verification','confirmed','admin_unpaid');

create unique index berry_event_receipt_fingerprint_once
on public.berry_event_registrations(receipt_fingerprint)
where receipt_fingerprint is not null;

create index berry_event_reg_event_state_idx
on public.berry_event_registrations(event_id,state);

grant select on public.berry_event_registrations to authenticated;

create policy berry_event_registration_owner_read
on public.berry_event_registrations
for select
to authenticated
using ((select auth.uid())=user_id);

create policy berry_event_registration_admin_read
on public.berry_event_registrations
for select
to authenticated
using ((select public.is_admin(auth.uid())));

create table public.berry_event_payment_audit(
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.berry_event_registrations(id),
  admin_id uuid not null references public.users(id),
  decision text not null check(decision in ('confirmed','rejected')),
  reason text,
  created_at timestamptz not null default now()
);

alter table public.berry_event_payment_audit enable row level security;
revoke all on public.berry_event_payment_audit from public,anon,authenticated;

create table public.berry_event_reschedules(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.berry_events(id) on delete cascade,
  version integer not null check(version>0),
  old_date date not null,
  old_start time not null,
  old_end time not null,
  new_date date not null,
  new_start time not null,
  new_end time not null,
  notified_at timestamptz not null,
  response_deadline timestamptz not null,
  created_by uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  unique(event_id,version)
);

alter table public.berry_event_reschedules enable row level security;
revoke all on public.berry_event_reschedules from public,anon,authenticated;

create table public.berry_event_reschedule_responses(
  id uuid primary key default gen_random_uuid(),
  reschedule_id uuid not null references public.berry_event_reschedules(id) on delete cascade,
  registration_id uuid not null references public.berry_event_registrations(id) on delete cascade,
  user_id uuid references public.users(id),
  response text check(response in ('accepted','declined','auto_cancelled','withdrawn')),
  responded_at timestamptz,
  unique(reschedule_id,registration_id)
);

alter table public.berry_event_reschedule_responses enable row level security;
revoke all on public.berry_event_reschedule_responses from public,anon,authenticated;

create table public.berry_event_refund_requests(
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.berry_event_registrations(id),
  user_id uuid references public.users(id),
  amount numeric(12,2) not null check(amount>=0),
  status text not null check(status in ('awaiting_preference','reconcile_payment','manual_refund_pending','credited','refunded','closed_no_refund')),
  preference text check(preference in ('balance','gcash','bank')),
  receiving_details jsonb,
  preference_deadline timestamptz,
  selected_at timestamptz,
  reconciliation_reason text,
  processed_by uuid references public.users(id),
  refund_reference text,
  proof_path text,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.berry_event_refund_requests enable row level security;
revoke all on public.berry_event_refund_requests from public,anon,authenticated;

create table public.berry_event_notifications(
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id),
  recipient_contact text,
  event_id uuid not null references public.berry_events(id) on delete cascade,
  registration_id uuid references public.berry_event_registrations(id) on delete cascade,
  reschedule_id uuid references public.berry_event_reschedules(id) on delete cascade,
  kind text not null check(kind in ('facility_cancelled','rescheduled','refund_required','refund_completed')),
  channel text not null check(channel in ('profile','email','manual')),
  status text not null default 'pending' check(status in ('pending','sending','accepted','uncertain','skipped')),
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  check (
    (channel in ('profile','email') and user_id is not null)
    or
    (channel='manual' and nullif(btrim(recipient_contact),'') is not null)
  )
);

alter table public.berry_event_notifications enable row level security;

grant select on public.berry_event_notifications to authenticated;

create policy berry_event_notification_owner_read
on public.berry_event_notifications
for select
to authenticated
using ((select auth.uid())=user_id and channel='profile');

create policy berry_event_notification_admin_read
on public.berry_event_notifications
for select
to authenticated
using ((select public.is_admin(auth.uid())));

alter table public.balance_transactions
  drop constraint berry_balance_transaction_type,
  add constraint berry_balance_transaction_type
    check (type in ('conversion','admin_credit','admin_deduct','booking_payment','event_payment','event_refund')),
  add column event_registration_id uuid references public.berry_event_registrations(id);

create unique index berry_event_balance_payment_once
on public.balance_transactions(event_registration_id)
where type='event_payment';

create unique index berry_event_balance_refund_once
on public.balance_transactions(event_registration_id)
where type='event_refund';

create or replace function public.berry_save_event_draft(p_event jsonb)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_id uuid;
  v_access text;
  v_mode text;
  v_capacity integer;
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  v_access:=coalesce(p_event->>'registration_access','disabled');
  v_mode:=coalesce(p_event->>'registration_mode',case when v_access='disabled' then 'announcement' else 'free' end);
  v_capacity:=case when v_access='disabled' then null else coalesce((p_event->>'capacity')::integer,10) end;

  insert into public.berry_events(
    court_id,title,description,event_type,event_date,start_time,end_time,
    capacity,reserve_court,registration_mode,fee,award_vip,vip_points,poster_path,
    visibility,registration_access,registration_deadline
  )
  values(
    (p_event->>'court_id')::uuid,
    p_event->>'title',
    coalesce(p_event->>'description',''),
    p_event->>'event_type',
    (p_event->>'event_date')::date,
    (p_event->>'start_time')::time,
    (p_event->>'end_time')::time,
    v_capacity,
    coalesce((p_event->>'reserve_court')::boolean,true),
    v_mode,
    coalesce((p_event->>'fee')::numeric,0),
    coalesce((p_event->>'award_vip')::boolean,false),
    coalesce((p_event->>'vip_points')::integer,0),
    p_event->>'poster_path',
    coalesce(p_event->>'visibility','public'),
    v_access,
    nullif(p_event->>'registration_deadline','')::timestamptz
  )
  returning id into v_id;

  return v_id;
end $$;

create or replace function public.berry_edit_event_draft(p_id uuid,p_event jsonb)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_access text;
  v_mode text;
  v_capacity integer;
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  v_access:=coalesce(p_event->>'registration_access','disabled');
  v_mode:=coalesce(p_event->>'registration_mode',case when v_access='disabled' then 'announcement' else 'free' end);
  v_capacity:=case when v_access='disabled' then null else coalesce((p_event->>'capacity')::integer,10) end;

  update public.berry_events
  set title=p_event->>'title',
      description=coalesce(p_event->>'description',''),
      event_type=p_event->>'event_type',
      event_date=(p_event->>'event_date')::date,
      start_time=(p_event->>'start_time')::time,
      end_time=(p_event->>'end_time')::time,
      capacity=v_capacity,
      reserve_court=coalesce((p_event->>'reserve_court')::boolean,true),
      registration_mode=v_mode,
      fee=coalesce((p_event->>'fee')::numeric,0),
      award_vip=coalesce((p_event->>'award_vip')::boolean,false),
      vip_points=coalesce((p_event->>'vip_points')::integer,0),
      poster_path=case when p_event ? 'poster_path' then p_event->>'poster_path' else poster_path end,
      visibility=coalesce(p_event->>'visibility','public'),
      registration_access=v_access,
      registration_deadline=nullif(p_event->>'registration_deadline','')::timestamptz
  where id=p_id and status='draft';

  if not found then raise exception 'Draft event required'; end if;
  return p_id;
end $$;

create or replace function public.berry_event_catalog()
returns table(
  id uuid,
  title text,
  event_date date,
  start_time time,
  end_time time,
  locked boolean,
  event_type text,
  description text,
  poster_path text,
  registration_mode text,
  registration_access text,
  fee numeric,
  capacity integer
)
language sql
stable
security definer
set search_path=''
as $$
  select
    e.id,
    e.title,
    e.event_date,
    e.start_time,
    e.end_time,
    (e.visibility='private') as locked,
    case when e.visibility='public' then e.event_type else null end,
    case when e.visibility='public' then e.description else null end,
    case when e.visibility='public' then e.poster_path else null end,
    case when e.visibility='public' then e.registration_mode else null end,
    case when e.visibility='public' then e.registration_access else null end,
    case when e.visibility='public' then e.fee else null end,
    case when e.visibility='public' then e.capacity else null end
  from public.berry_events e
  where e.status in ('published','completed')
    and e.visibility in ('public','private')
  order by e.event_date,e.start_time,e.id
$$;

create or replace function public.berry_rotate_event_invite(p_event uuid)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  t uuid:=gen_random_uuid();
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  if not exists(
    select 1
    from public.berry_events
    where id=p_event
      and visibility<>'hidden'
      and (visibility in ('private','unlisted') or registration_access='invitation')
  ) then
    raise exception 'Invitation unavailable';
  end if;

  insert into public.berry_event_invites(event_id,token,created_at,rotated_at)
  values(p_event,t,clock_timestamp(),clock_timestamp())
  on conflict(event_id) do update
    set token=excluded.token,rotated_at=clock_timestamp();

  return t;
end $$;

create or replace function public.berry_revoke_event_invite(p_event uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  delete from public.berry_event_invites where event_id=p_event;
end $$;

create or replace function public.berry_admin_event_invite(p_event uuid)
returns uuid
language plpgsql
stable
security definer
set search_path=''
as $$
declare t uuid;
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  select token into t from public.berry_event_invites where event_id=p_event;
  return t;
end $$;

create or replace function public.berry_invited_event(p_token uuid)
returns table(
  id uuid,
  title text,
  description text,
  event_date date,
  start_time time,
  end_time time,
  event_type text,
  registration_mode text,
  registration_access text,
  fee numeric,
  capacity integer,
  poster_path text
)
language plpgsql
security definer
set search_path=''
as $$
begin
  if auth.uid() is null then
    raise exception 'Login required' using errcode='42501';
  end if;

  return query
  select
    e.id,e.title,e.description,e.event_date,e.start_time,e.end_time,
    e.event_type,e.registration_mode,e.registration_access,e.fee,e.capacity,
    case when e.visibility='public' then e.poster_path else null end
  from public.berry_event_invites i
  join public.berry_events e on e.id=i.event_id
  where i.token=p_token
    and e.status='published'
    and e.visibility<>'hidden'
    and (e.visibility in ('private','unlisted') or e.registration_access='invitation');
end $$;

create or replace function public.berry_publish_event(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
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
        and c.status='active'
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
end $$;

create or replace function public.berry_event_register(
  p_event uuid,
  p_token uuid default null,
  p_agreed boolean default false
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  e public.berry_events%rowtype;
  u uuid:=auth.uid();
  r uuid;
  v_start timestamptz;
begin
  if u is null then
    raise exception 'Login required' using errcode='42501';
  end if;

  select * into e from public.berry_events where id=p_event for update;

  if not found
     or e.status<>'published'
     or e.visibility='hidden'
     or e.registration_access not in ('public','invitation')
     or e.registration_mode not in ('free','paid')
     or e.capacity is null then
    raise exception 'Registration unavailable';
  end if;

  v_start:=((e.event_date+e.start_time) at time zone 'Asia/Manila');

  if clock_timestamp()>=least(coalesce(e.registration_deadline,v_start),v_start) then
    raise exception 'Registration closed';
  end if;

  if (
    e.registration_access='invitation'
    or e.visibility in ('private','unlisted')
  ) and not exists(
    select 1
    from public.berry_event_invites i
    where i.event_id=e.id and i.token=p_token
  ) then
    raise exception 'Invitation required' using errcode='42501';
  end if;

  if e.registration_mode='paid' and p_agreed is distinct from true then
    raise exception 'Agreement required';
  end if;

  perform public.berry_assert_customer_booking(u,false);

  update public.berry_event_registrations
  set state='expired'
  where event_id=e.id
    and state='held'
    and expires_at<=clock_timestamp();

  if exists(
    select 1
    from public.berry_event_registrations
    where event_id=e.id
      and user_id=u
      and state in ('held','pending_verification','confirmed','admin_unpaid')
  ) then
    raise exception 'Already registered';
  end if;

  if (
    select count(*)
    from public.berry_event_registrations
    where event_id=e.id
      and state in ('held','pending_verification','confirmed','admin_unpaid')
  )>=e.capacity then
    raise exception 'Event full';
  end if;

  insert into public.berry_event_registrations(
    event_id,user_id,source,state,original_amount,amount,fee_mode,payment_method,
    expires_at,terms_version,terms_accepted_at
  )
  values(
    e.id,u,'customer',
    case when e.registration_mode='free' then 'confirmed' else 'held' end,
    e.fee,e.fee,'standard',
    case when e.registration_mode='free' then 'free' else null end,
    case when e.registration_mode='paid' then clock_timestamp()+interval '15 minutes' end,
    case when e.registration_mode='paid' then 'event-nonrefund-v1' end,
    case when e.registration_mode='paid' then clock_timestamp() end
  )
  returning id into r;

  return r;
end $$;

create or replace function public.berry_event_submit_receipt(
  p_registration uuid,
  p_path text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  r public.berry_event_registrations%rowtype;
  o storage.objects%rowtype;
  fp text;
  sz bigint;
begin
  if auth.uid() is null then
    raise exception 'Login required' using errcode='42501';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=p_registration
  for update;

  if not found or r.user_id<>auth.uid() then
    raise exception 'Registration unavailable' using errcode='42501';
  end if;

  if r.state<>'held' or r.expires_at<=clock_timestamp() then
    raise exception 'Hold unavailable';
  end if;

  select * into o
  from storage.objects
  where bucket_id='berry-event-payment-receipts'
    and name=p_path
    and owner_id=auth.uid()::text
    and split_part(name,'/',1)=auth.uid()::text
    and archived_at is null
    and not coalesce(is_delete_marker,false);

  if not found then
    raise exception 'Receipt object unavailable';
  end if;

  if coalesce(o.metadata->>'mimetype','') not in ('image/jpeg','image/png','image/webp') then
    raise exception 'Invalid receipt type';
  end if;

  if coalesce(o.metadata->>'size','') !~ '^[0-9]{1,10}$' then
    raise exception 'Invalid receipt size';
  end if;

  sz:=(o.metadata->>'size')::bigint;
  if sz<1 or sz>5242880 then
    raise exception 'Invalid receipt size';
  end if;

  fp:=nullif(lower(trim(both '"' from coalesce(o.metadata->>'eTag',''))),'');

  if fp is null then
    raise exception 'Receipt fingerprint unavailable';
  end if;

  begin
    update public.berry_event_registrations
    set state='pending_verification',
        expires_at=null,
        payment_method='gcash',
        receipt_path=p_path,
        receipt_fingerprint=fp,
        submitted_at=clock_timestamp()
    where id=r.id;
  exception
    when unique_violation then
      raise exception 'Receipt already submitted';
  end;
end $$;

create or replace function public.berry_event_pay_balance(p_registration uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  r public.berry_event_registrations%rowtype;
  u uuid:=auth.uid();
  v_balance numeric;
begin
  if u is null then
    raise exception 'Login required' using errcode='42501';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=p_registration
  for update;

  if not found or r.user_id<>u then
    raise exception 'Registration unavailable' using errcode='42501';
  end if;

  if r.state<>'held' or r.expires_at<=clock_timestamp() then
    raise exception 'Payment hold unavailable';
  end if;

  if r.terms_accepted_at is null then
    raise exception 'Agreement required';
  end if;

  perform public.berry_assert_customer_booking(u,true);

  select balance into v_balance
  from public.users
  where id=u
  for update;

  if v_balance is null or v_balance::text in ('NaN','Infinity','-Infinity') then
    raise exception 'Invalid account balance';
  end if;

  if v_balance<r.amount then
    raise exception 'Insufficient balance';
  end if;

  update public.users
  set balance=v_balance-r.amount
  where id=u;

  insert into public.balance_transactions(
    user_id,amount,type,description,event_registration_id
  )
  values(
    u,-r.amount,'event_payment','Event registration payment',r.id
  );

  update public.berry_event_registrations
  set state='confirmed',
      expires_at=null,
      payment_method='balance',
      paid_at=clock_timestamp()
  where id=r.id;

  return jsonb_build_object(
    'success',true,
    'registrationId',r.id,
    'newBalance',v_balance-r.amount
  );
end $$;

create or replace function public.berry_event_verify_payment(
  p_registration uuid,
  p_approve boolean,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  a uuid:=auth.uid();
  r public.berry_event_registrations%rowtype;
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  if p_approve is distinct from true and nullif(btrim(p_reason),'') is null then
    raise exception 'Rejection reason required';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=p_registration
  for update;

  if not found
     or r.receipt_path is null
     or r.payment_method<>'gcash'
     or r.state not in ('pending_verification','withdrawn')
     or r.verified_at is not null then
    raise exception 'Payment verification unavailable';
  end if;

  if r.state='pending_verification' then
    perform 1
    from public.berry_events
    where id=r.event_id and status='published'
    for update;

    if not found then
      raise exception 'Published event required';
    end if;

    update public.berry_event_registrations
    set state=case when p_approve then 'confirmed' else 'rejected' end,
        paid_at=case when p_approve then clock_timestamp() else null end,
        verified_at=clock_timestamp(),
        verified_by=a,
        rejection_reason=case when p_approve then null else btrim(p_reason) end
    where id=r.id;
  else
    update public.berry_event_registrations
    set paid_at=case when p_approve then clock_timestamp() else paid_at end,
        verified_at=clock_timestamp(),
        verified_by=a,
        rejection_reason=case when p_approve then null else btrim(p_reason) end
    where id=r.id;
  end if;

  insert into public.berry_event_payment_audit(
    registration_id,admin_id,decision,reason
  )
  values(
    r.id,a,
    case when p_approve then 'confirmed' else 'rejected' end,
    case when p_approve then null else btrim(p_reason) end
  );
end $$;

create or replace function public.berry_event_admin_add_participant(
  p_event uuid,
  p_user uuid default null,
  p_guest_name text default null,
  p_guest_contact text default null,
  p_fee_mode text default 'standard',
  p_adjusted_amount numeric default null,
  p_reason text default null,
  p_payment_state text default 'unpaid'
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  e public.berry_events%rowtype;
  a uuid:=auth.uid();
  v_amount numeric;
  v_state text;
  v_method text;
  r uuid;
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  select * into e
  from public.berry_events
  where id=p_event
  for update;

  if not found or e.status not in ('draft','published') or e.capacity is null then
    raise exception 'Participant management unavailable';
  end if;

  if e.status='published'
     and ((e.event_date+e.end_time) at time zone 'Asia/Manila')<=clock_timestamp() then
    raise exception 'Event already ended';
  end if;

  if (p_user is null)=(nullif(btrim(p_guest_name),'') is null) then
    raise exception 'Choose an existing customer or manual guest';
  end if;

  if p_user is not null then
    perform 1 from public.users where id=p_user and not is_admin;
    if not found then raise exception 'Customer unavailable'; end if;
  elsif nullif(btrim(p_guest_contact),'') is null then
    raise exception 'Guest contact required';
  end if;

  if p_fee_mode='standard' then
    v_amount:=e.fee;
  elsif p_fee_mode='adjusted' then
    if p_adjusted_amount is null
       or p_adjusted_amount<0
       or nullif(btrim(p_reason),'') is null then
      raise exception 'Adjusted fee and reason required';
    end if;
    v_amount:=p_adjusted_amount;
  elsif p_fee_mode='waived' then
    if nullif(btrim(p_reason),'') is null then
      raise exception 'Waiver reason required';
    end if;
    v_amount:=0;
  else
    raise exception 'Invalid fee mode';
  end if;

  if p_payment_state not in ('paid','unpaid','complimentary') then
    raise exception 'Invalid payment state';
  end if;

  if p_payment_state='complimentary' and v_amount<>0 then
    raise exception 'Complimentary participant must have zero fee';
  end if;

  if (
    select count(*)
    from public.berry_event_registrations
    where event_id=e.id
      and state in ('held','pending_verification','confirmed','admin_unpaid')
  )>=e.capacity then
    raise exception 'Event full';
  end if;

  v_state:=case when p_payment_state='unpaid' then 'admin_unpaid' else 'confirmed' end;

  v_method:=case
    when p_payment_state='complimentary' then 'complimentary'
    when p_payment_state='paid' then 'admin_recorded'
    else null
  end;

  insert into public.berry_event_registrations(
    event_id,user_id,guest_name,guest_contact,source,state,
    original_amount,amount,fee_mode,payment_method,adjustment_reason,
    added_by,paid_at
  )
  values(
    e.id,p_user,nullif(btrim(p_guest_name),''),nullif(btrim(p_guest_contact),''),
    'admin',v_state,e.fee,v_amount,p_fee_mode,v_method,
    case when p_fee_mode in ('adjusted','waived') then btrim(p_reason) end,
    a,
    case when p_payment_state='paid' then clock_timestamp() else null end
  )
  returning id into r;

  return r;
end $$;

create or replace function public.berry_event_admin_settle_participant(
  p_registration uuid,
  p_settlement text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  a uuid:=auth.uid();
  r public.berry_event_registrations%rowtype;
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=p_registration
  for update;

  if not found or r.state<>'admin_unpaid' then
    raise exception 'Unpaid administrator-added participant required';
  end if;

  if p_settlement='paid' then
    update public.berry_event_registrations
    set state='confirmed',
        payment_method='admin_recorded',
        paid_at=clock_timestamp(),
        settlement_note=nullif(btrim(p_reason),'')
    where id=r.id;
  elsif p_settlement='complimentary' then
    if nullif(btrim(p_reason),'') is null then
      raise exception 'Complimentary reason required';
    end if;

    update public.berry_event_registrations
    set state='confirmed',
        amount=0,
        fee_mode='waived',
        payment_method='complimentary',
        adjustment_reason=btrim(p_reason),
        settlement_note=btrim(p_reason)
    where id=r.id;
  else
    raise exception 'Invalid settlement';
  end if;
end $$;

create or replace function public.berry_event_set_capacity(
  p_event uuid,
  p_capacity integer
)
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare
  active_count integer;
begin
  if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  perform 1
  from public.berry_events
  where id=p_event
    and status='published'
    and registration_access<>'disabled'
  for update;

  if not found then
    raise exception 'Published registrable event required';
  end if;

  if p_capacity is null or p_capacity<=0 then
    raise exception 'Positive capacity required';
  end if;

  select count(*) into active_count
  from public.berry_event_registrations
  where event_id=p_event
    and state in ('held','pending_verification','confirmed','admin_unpaid');

  if p_capacity<active_count then
    raise exception 'Capacity below active registrations';
  end if;

  update public.berry_events
  set capacity=p_capacity
  where id=p_event;

  return p_capacity;
end $$;

create or replace function public.berry_event_withdraw(p_registration uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  r public.berry_event_registrations%rowtype;
  e public.berry_events%rowtype;
  u uuid:=auth.uid();
begin
  if u is null then
    raise exception 'Login required' using errcode='42501';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=p_registration
  for update;

  if not found or r.user_id<>u then
    raise exception 'Registration unavailable' using errcode='42501';
  end if;

  select * into e
  from public.berry_events
  where id=r.event_id
  for update;

  if ((e.event_date+e.start_time) at time zone 'Asia/Manila')<=clock_timestamp() then
    raise exception 'Event already started';
  end if;

  if r.state not in ('held','pending_verification','confirmed','admin_unpaid') then
    raise exception 'Registration not active';
  end if;

  update public.berry_event_registrations
  set state='withdrawn',
      withdrawn_at=clock_timestamp()
  where id=r.id;

  update public.berry_event_reschedule_responses
  set response='withdrawn',
      responded_at=clock_timestamp()
  where registration_id=r.id
    and response is null;
end $$;

create or replace function public.berry_my_event_passes()
returns table(
  registration_id uuid,
  event_id uuid,
  title text,
  event_date date,
  start_time time,
  end_time time,
  valid_until timestamptz
)
language sql
stable
security definer
set search_path=''
as $$
  select
    r.id,
    e.id,
    e.title,
    e.event_date,
    e.start_time,
    e.end_time,
    ((e.event_date+e.end_time) at time zone 'Asia/Manila')
  from public.berry_event_registrations r
  join public.berry_events e on e.id=r.event_id
  where auth.uid() is not null
    and r.user_id=auth.uid()
    and r.state='confirmed'
    and e.status='published'
    and ((e.event_date+e.end_time) at time zone 'Asia/Manila')>clock_timestamp()
  order by e.event_date,e.start_time,e.id
$$;

create or replace function public.berry_event_cancel_facility(
  p_event uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  a uuid:=auth.uid();
  e public.berry_events%rowtype;
  r record;
  v_balance numeric;
  v_closure uuid;
  v_cancelled_at timestamptz:=clock_timestamp();
  v_refund uuid;
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  if nullif(btrim(p_reason),'') is null then
    raise exception 'Cancellation reason required';
  end if;

  select * into e
  from public.berry_events
  where id=p_event
  for update;

  if not found or e.status<>'published' then
    raise exception 'Published event required';
  end if;

  v_closure:=e.closure_id;

  update public.berry_events
  set status='cancelled',
      closure_id=null,
      cancelled_at=v_cancelled_at,
      cancellation_reason=btrim(p_reason)
  where id=e.id;

  if v_closure is not null then
    delete from public.closures where id=v_closure;
    if not found then raise exception 'Reserved event closure missing'; end if;
  end if;

  update public.berry_event_reschedule_responses p
  set response='auto_cancelled',
      responded_at=v_cancelled_at
  from public.berry_event_reschedules s
  where p.reschedule_id=s.id
    and s.event_id=e.id
    and p.response is null;

  for r in
    select *
    from public.berry_event_registrations
    where event_id=e.id
      and state in ('held','pending_verification','confirmed','admin_unpaid')
    for update
  loop
    v_refund:=null;

    if r.payment_method='balance'
       and r.state='confirmed'
       and r.user_id is not null then
      select balance into v_balance
      from public.users
      where id=r.user_id
      for update;

      update public.users
      set balance=v_balance+r.amount
      where id=r.user_id;

      insert into public.balance_transactions(
        user_id,amount,type,description,event_registration_id
      )
      values(
        r.user_id,r.amount,'event_refund','Facility-cancelled event refund',r.id
      );

      insert into public.berry_event_refund_requests(
        registration_id,user_id,amount,status,preference,completed_at
      )
      values(
        r.id,r.user_id,r.amount,'credited','balance',v_cancelled_at
      )
      returning id into v_refund;

    elsif r.payment_method='gcash'
          and r.user_id is not null
          and r.state='confirmed' then
      insert into public.berry_event_refund_requests(
        registration_id,user_id,amount,status,preference_deadline
      )
      values(
        r.id,r.user_id,r.amount,'awaiting_preference',v_cancelled_at+interval '72 hours'
      )
      returning id into v_refund;

    elsif r.payment_method='gcash'
          and r.user_id is not null
          and r.state='pending_verification' then
      insert into public.berry_event_refund_requests(
        registration_id,user_id,amount,status,preference_deadline
      )
      values(
        r.id,r.user_id,r.amount,'reconcile_payment',v_cancelled_at+interval '72 hours'
      )
      returning id into v_refund;

    elsif r.payment_method='admin_recorded'
          and r.state='confirmed'
          and r.amount>0 then
      insert into public.berry_event_refund_requests(
        registration_id,user_id,amount,status
      )
      values(
        r.id,r.user_id,r.amount,'manual_refund_pending'
      )
      returning id into v_refund;
    end if;

    update public.berry_event_registrations
    set state='cancelled'
    where id=r.id;

    if r.user_id is not null then
      insert into public.berry_event_notifications(
        user_id,event_id,registration_id,kind,channel,payload,dedupe_key
      )
      values
        (
          r.user_id,e.id,r.id,'facility_cancelled','profile',
          jsonb_build_object('reason',btrim(p_reason)),
          'cancel:'||e.id||':'||r.id||':profile'
        ),
        (
          r.user_id,e.id,r.id,'facility_cancelled','email',
          jsonb_build_object('reason',btrim(p_reason)),
          'cancel:'||e.id||':'||r.id||':email'
        )
      on conflict(dedupe_key) do nothing;

      if v_refund is not null
         and exists(
           select 1
           from public.berry_event_refund_requests q
           where q.id=v_refund and q.status='awaiting_preference'
         ) then
        insert into public.berry_event_notifications(
          user_id,event_id,registration_id,kind,channel,payload,dedupe_key
        )
        values
          (
            r.user_id,e.id,r.id,'refund_required','profile',
            jsonb_build_object('refund_id',v_refund,'deadline',v_cancelled_at+interval '72 hours'),
            'refund-required:'||v_refund||':profile'
          ),
          (
            r.user_id,e.id,r.id,'refund_required','email',
            jsonb_build_object('refund_id',v_refund,'deadline',v_cancelled_at+interval '72 hours'),
            'refund-required:'||v_refund||':email'
          )
        on conflict(dedupe_key) do nothing;
      end if;
    else
      insert into public.berry_event_notifications(
        recipient_contact,event_id,registration_id,kind,channel,payload,dedupe_key
      )
      values(
        r.guest_contact,e.id,r.id,'facility_cancelled','manual',
        jsonb_build_object('reason',btrim(p_reason)),
        'cancel:'||e.id||':'||r.id||':manual'
      )
      on conflict(dedupe_key) do nothing;
    end if;
  end loop;
end $$;

create or replace function public.berry_event_reconcile_cancelled_gcash(
  p_refund uuid,
  p_was_paid boolean,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  a uuid:=auth.uid();
  q public.berry_event_refund_requests%rowtype;
  r public.berry_event_registrations%rowtype;
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  if nullif(btrim(p_reason),'') is null then
    raise exception 'Reconciliation reason required';
  end if;

  select * into q
  from public.berry_event_refund_requests
  where id=p_refund
  for update;

  if not found or q.status<>'reconcile_payment' then
    raise exception 'Reconciliation unavailable';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=q.registration_id;

  if p_was_paid then
    update public.berry_event_refund_requests
    set status='awaiting_preference',
        reconciliation_reason=btrim(p_reason)
    where id=q.id;

    update public.berry_event_registrations
    set paid_at=coalesce(paid_at,clock_timestamp()),
        verified_at=coalesce(verified_at,clock_timestamp()),
        verified_by=coalesce(verified_by,a)
    where id=q.registration_id;

    if q.user_id is not null then
      insert into public.berry_event_notifications(
        user_id,event_id,registration_id,kind,channel,payload,dedupe_key
      )
      values
        (
          q.user_id,r.event_id,r.id,'refund_required','profile',
          jsonb_build_object('refund_id',q.id,'deadline',q.preference_deadline),
          'refund-required:'||q.id||':profile'
        ),
        (
          q.user_id,r.event_id,r.id,'refund_required','email',
          jsonb_build_object('refund_id',q.id,'deadline',q.preference_deadline),
          'refund-required:'||q.id||':email'
        )
      on conflict(dedupe_key) do nothing;
    end if;

    return 'awaiting_preference';
  end if;

  update public.berry_event_refund_requests
  set status='closed_no_refund',
      reconciliation_reason=btrim(p_reason),
      completed_at=clock_timestamp()
  where id=q.id;

  update public.berry_event_registrations
  set verified_at=coalesce(verified_at,clock_timestamp()),
      verified_by=coalesce(verified_by,a),
      rejection_reason=btrim(p_reason)
  where id=q.registration_id;

  return 'closed_no_refund';
end $$;

create or replace function public.berry_event_choose_refund(
  p_request uuid,
  p_preference text,
  p_receiving_details jsonb default null
)
returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  q public.berry_event_refund_requests%rowtype;
  r public.berry_event_registrations%rowtype;
  v_balance numeric;
begin
  if auth.uid() is null then
    raise exception 'Login required' using errcode='42501';
  end if;

  select * into q
  from public.berry_event_refund_requests
  where id=p_request
  for update;

  if not found or q.user_id<>auth.uid() then
    raise exception 'Refund request unavailable' using errcode='42501';
  end if;

  if q.status<>'awaiting_preference'
     or q.preference_deadline is null
     or clock_timestamp()>=q.preference_deadline then
    raise exception 'Refund preference unavailable';
  end if;

  if p_preference not in ('balance','gcash','bank') then
    raise exception 'Invalid refund preference';
  end if;

  if p_preference in ('gcash','bank')
     and (p_receiving_details is null or p_receiving_details='{}'::jsonb) then
    raise exception 'Receiving details required';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=q.registration_id;

  if p_preference='balance' then
    select balance into v_balance
    from public.users
    where id=q.user_id
    for update;

    if v_balance is null or v_balance::text in ('NaN','Infinity','-Infinity') then
      raise exception 'Invalid account balance';
    end if;

    update public.users
    set balance=v_balance+q.amount
    where id=q.user_id;

    insert into public.balance_transactions(
      user_id,amount,type,description,event_registration_id
    )
    values(
      q.user_id,q.amount,'event_refund',
      'Facility-cancelled event GCash refund credited to balance',
      q.registration_id
    );

    update public.berry_event_refund_requests
    set status='credited',
        preference='balance',
        receiving_details=null,
        selected_at=clock_timestamp(),
        completed_at=clock_timestamp()
    where id=q.id;

    insert into public.berry_event_notifications(
      user_id,event_id,registration_id,kind,channel,payload,dedupe_key
    )
    values
      (
        q.user_id,r.event_id,r.id,'refund_completed','profile',
        jsonb_build_object('refund_id',q.id,'method','balance'),
        'refund-complete:'||q.id||':profile'
      ),
      (
        q.user_id,r.event_id,r.id,'refund_completed','email',
        jsonb_build_object('refund_id',q.id,'method','balance'),
        'refund-complete:'||q.id||':email'
      )
    on conflict(dedupe_key) do nothing;

    return 'credited';
  end if;

  update public.berry_event_refund_requests
  set status='manual_refund_pending',
      preference=p_preference,
      receiving_details=p_receiving_details,
      selected_at=clock_timestamp()
  where id=q.id;

  return 'manual_refund_pending';
end $$;

create or replace function public.berry_event_complete_manual_refund(
  p_request uuid,
  p_reference text,
  p_proof_path text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  q public.berry_event_refund_requests%rowtype;
  r public.berry_event_registrations%rowtype;
  o storage.objects%rowtype;
  a uuid:=auth.uid();
  sz bigint;
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  if nullif(btrim(p_reference),'') is null
     or nullif(btrim(p_proof_path),'') is null then
    raise exception 'Refund reference and proof required';
  end if;

  select * into q
  from public.berry_event_refund_requests
  where id=p_request
  for update;

  if not found or q.status<>'manual_refund_pending' then
    raise exception 'Refund unavailable';
  end if;

  select * into o
  from storage.objects
  where bucket_id='berry-event-refund-proofs'
    and name=p_proof_path
    and owner_id=a::text
    and split_part(name,'/',1)=a::text
    and archived_at is null
    and not coalesce(is_delete_marker,false);

  if not found then
    raise exception 'Refund proof unavailable';
  end if;

  if coalesce(o.metadata->>'mimetype','') not in ('image/jpeg','image/png','image/webp') then
    raise exception 'Invalid refund proof type';
  end if;

  if coalesce(o.metadata->>'size','') !~ '^[0-9]{1,10}$' then
    raise exception 'Invalid refund proof size';
  end if;

  sz:=(o.metadata->>'size')::bigint;
  if sz<1 or sz>5242880 then
    raise exception 'Invalid refund proof size';
  end if;

  update public.berry_event_refund_requests
  set status='refunded',
      processed_by=a,
      refund_reference=btrim(p_reference),
      proof_path=p_proof_path,
      completed_at=clock_timestamp()
  where id=q.id;

  select * into r
  from public.berry_event_registrations
  where id=q.registration_id;

  if q.user_id is not null then
    insert into public.berry_event_notifications(
      user_id,event_id,registration_id,kind,channel,payload,dedupe_key
    )
    values
      (
        q.user_id,r.event_id,r.id,'refund_completed','profile',
        jsonb_build_object('refund_id',q.id,'method',coalesce(q.preference,'manual')),
        'refund-complete:'||q.id||':profile'
      ),
      (
        q.user_id,r.event_id,r.id,'refund_completed','email',
        jsonb_build_object('refund_id',q.id,'method',coalesce(q.preference,'manual')),
        'refund-complete:'||q.id||':email'
      )
    on conflict(dedupe_key) do nothing;
  else
    insert into public.berry_event_notifications(
      recipient_contact,event_id,registration_id,kind,channel,payload,dedupe_key
    )
    values(
      r.guest_contact,r.event_id,r.id,'refund_completed','manual',
      jsonb_build_object('refund_id',q.id,'method','manual'),
      'refund-complete:'||q.id||':manual'
    )
    on conflict(dedupe_key) do nothing;
  end if;
end $$;

create or replace function public.berry_event_reschedule(
  p_event uuid,
  p_new_date date,
  p_new_start time,
  p_new_end time
)
returns void
language plpgsql
security definer
set search_path=''
as $$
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
        and c.status='active'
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
end $$;

create or replace function public.berry_event_answer_reschedule(
  p_response uuid,
  p_accept boolean
)
returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  q public.berry_event_reschedule_responses%rowtype;
  s public.berry_event_reschedules%rowtype;
  r public.berry_event_registrations%rowtype;
  v_balance numeric;
  v_refund uuid;
begin
  if auth.uid() is null then
    raise exception 'Login required' using errcode='42501';
  end if;

  select * into q
  from public.berry_event_reschedule_responses
  where id=p_response
  for update;

  if not found or q.user_id<>auth.uid() then
    raise exception 'Response unavailable' using errcode='42501';
  end if;

  if q.response is not null then
    raise exception 'Response closed';
  end if;

  select * into s
  from public.berry_event_reschedules
  where id=q.reschedule_id;

  if clock_timestamp()>=s.response_deadline then
    raise exception 'Response closed';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=q.registration_id
  for update;

  if r.state not in ('confirmed','admin_unpaid') then
    raise exception 'Registration inactive';
  end if;

  if p_accept then
    update public.berry_event_reschedule_responses
    set response='accepted',
        responded_at=clock_timestamp()
    where id=q.id;

    return 'accepted';
  end if;

  update public.berry_event_registrations
  set state='cancelled'
  where id=r.id;

  if r.state='confirmed' and r.amount>0 then
    if r.payment_method='balance' and r.user_id is not null then
      select balance into v_balance
      from public.users
      where id=r.user_id
      for update;

      update public.users
      set balance=v_balance+r.amount
      where id=r.user_id;

      insert into public.balance_transactions(
        user_id,amount,type,description,event_registration_id
      )
      values(
        r.user_id,r.amount,'event_refund','Declined event reschedule refund',r.id
      );

      insert into public.berry_event_refund_requests(
        registration_id,user_id,amount,status,preference,completed_at
      )
      values(
        r.id,r.user_id,r.amount,'credited','balance',clock_timestamp()
      )
      returning id into v_refund;

    elsif r.payment_method='gcash' and r.user_id is not null then
      insert into public.berry_event_refund_requests(
        registration_id,user_id,amount,status,preference_deadline
      )
      values(
        r.id,r.user_id,r.amount,'awaiting_preference',clock_timestamp()+interval '72 hours'
      )
      returning id into v_refund;

    elsif r.payment_method='admin_recorded' then
      insert into public.berry_event_refund_requests(
        registration_id,user_id,amount,status
      )
      values(
        r.id,r.user_id,r.amount,'manual_refund_pending'
      )
      returning id into v_refund;
    end if;
  end if;

  update public.berry_event_reschedule_responses
  set response='declined',
      responded_at=clock_timestamp()
  where id=q.id;

  if v_refund is not null
     and r.user_id is not null
     and exists(
       select 1
       from public.berry_event_refund_requests x
       where x.id=v_refund and x.status='awaiting_preference'
     ) then
    insert into public.berry_event_notifications(
      user_id,event_id,registration_id,reschedule_id,
      kind,channel,payload,dedupe_key
    )
    values
      (
        r.user_id,r.event_id,r.id,s.id,'refund_required','profile',
        jsonb_build_object('refund_id',v_refund,'deadline',clock_timestamp()+interval '72 hours'),
        'refund-required:'||v_refund||':profile'
      ),
      (
        r.user_id,r.event_id,r.id,s.id,'refund_required','email',
        jsonb_build_object('refund_id',v_refund,'deadline',clock_timestamp()+interval '72 hours'),
        'refund-required:'||v_refund||':email'
      )
    on conflict(dedupe_key) do nothing;
  end if;

  return 'declined';
end $$;

create or replace function public.berry_event_admin_answer_guest_reschedule(
  p_response uuid,
  p_accept boolean
)
returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  q public.berry_event_reschedule_responses%rowtype;
  s public.berry_event_reschedules%rowtype;
  r public.berry_event_registrations%rowtype;
  a uuid:=auth.uid();
begin
  if a is null or not coalesce(public.is_admin(a),false) then
    raise exception 'Administrator required' using errcode='42501';
  end if;

  select * into q
  from public.berry_event_reschedule_responses
  where id=p_response
  for update;

  if not found or q.user_id is not null or q.response is not null then
    raise exception 'Guest response unavailable';
  end if;

  select * into s
  from public.berry_event_reschedules
  where id=q.reschedule_id;

  if clock_timestamp()>=s.response_deadline then
    raise exception 'Guest response unavailable';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=q.registration_id
  for update;

  if r.state not in ('confirmed','admin_unpaid') then
    raise exception 'Registration inactive';
  end if;

  if p_accept then
    update public.berry_event_reschedule_responses
    set response='accepted',
        responded_at=clock_timestamp()
    where id=q.id;

    return 'accepted';
  end if;

  update public.berry_event_registrations
  set state='cancelled'
  where id=r.id;

  if r.state='confirmed'
     and r.payment_method='admin_recorded'
     and r.amount>0 then
    insert into public.berry_event_refund_requests(
      registration_id,user_id,amount,status
    )
    values(
      r.id,null,r.amount,'manual_refund_pending'
    );
  end if;

  update public.berry_event_reschedule_responses
  set response='declined',
      responded_at=clock_timestamp()
  where id=q.id;

  return 'declined';
end $$;

create or replace function public.berry_event_auto_credit_refunds()
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare
  q record;
  r public.berry_event_registrations%rowtype;
  v_balance numeric;
  n integer:=0;
begin
  for q in
    select *
    from public.berry_event_refund_requests
    where status='awaiting_preference'
      and preference_deadline<=clock_timestamp()
    order by preference_deadline,id
    for update skip locked
  loop
    select * into r
    from public.berry_event_registrations
    where id=q.registration_id;

    if q.user_id is null then
      update public.berry_event_refund_requests
      set status='manual_refund_pending'
      where id=q.id;
    else
      select balance into v_balance
      from public.users
      where id=q.user_id
      for update;

      if v_balance is null or v_balance::text in ('NaN','Infinity','-Infinity') then
        raise exception 'Invalid account balance';
      end if;

      update public.users
      set balance=v_balance+q.amount
      where id=q.user_id;

      insert into public.balance_transactions(
        user_id,amount,type,description,event_registration_id
      )
      values(
        q.user_id,q.amount,'event_refund',
        'Automatic event refund credit after 72-hour deadline',
        q.registration_id
      );

      update public.berry_event_refund_requests
      set status='credited',
          preference='balance',
          receiving_details=null,
          completed_at=clock_timestamp()
      where id=q.id;

      insert into public.berry_event_notifications(
        user_id,event_id,registration_id,kind,channel,payload,dedupe_key
      )
      values
        (
          q.user_id,r.event_id,r.id,'refund_completed','profile',
          jsonb_build_object('refund_id',q.id,'method','balance','automatic',true),
          'refund-complete:'||q.id||':profile'
        ),
        (
          q.user_id,r.event_id,r.id,'refund_completed','email',
          jsonb_build_object('refund_id',q.id,'method','balance','automatic',true),
          'refund-complete:'||q.id||':email'
        )
      on conflict(dedupe_key) do nothing;
    end if;

    n:=n+1;
  end loop;

  return n;
end $$;

create or replace function public.berry_event_expire_reschedule_responses()
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare
  q record;
  r public.berry_event_registrations%rowtype;
  v_balance numeric;
  n integer:=0;
begin
  for q in
    select
      p.id as response_id,
      p.registration_id,
      p.user_id,
      s.id as reschedule_id,
      s.response_deadline
    from public.berry_event_reschedule_responses p
    join public.berry_event_reschedules s on s.id=p.reschedule_id
    where p.response is null
      and s.response_deadline<=clock_timestamp()
    order by s.response_deadline,p.id
    for update of p skip locked
  loop
    select * into r
    from public.berry_event_registrations
    where id=q.registration_id
    for update;

    if r.state in ('confirmed','admin_unpaid') then
      update public.berry_event_registrations
      set state='cancelled'
      where id=r.id;

      if r.state='confirmed' and r.amount>0 then
        if r.user_id is null then
          if r.payment_method='admin_recorded' then
            insert into public.berry_event_refund_requests(
              registration_id,user_id,amount,status
            )
            values(
              r.id,null,r.amount,'manual_refund_pending'
            )
            on conflict(registration_id) do nothing;
          end if;
        else
          select balance into v_balance
          from public.users
          where id=r.user_id
          for update;

          if v_balance is null or v_balance::text in ('NaN','Infinity','-Infinity') then
            raise exception 'Invalid account balance';
          end if;

          update public.users
          set balance=v_balance+r.amount
          where id=r.user_id;

          insert into public.balance_transactions(
            user_id,amount,type,description,event_registration_id
          )
          values(
            r.user_id,r.amount,'event_refund',
            'Automatic event reschedule credit after response deadline',
            r.id
          );

          insert into public.berry_event_refund_requests(
            registration_id,user_id,amount,status,preference,completed_at
          )
          values(
            r.id,r.user_id,r.amount,'credited','balance',clock_timestamp()
          )
          on conflict(registration_id) do nothing;

          insert into public.berry_event_notifications(
            user_id,event_id,registration_id,reschedule_id,
            kind,channel,payload,dedupe_key
          )
          values
            (
              r.user_id,r.event_id,r.id,q.reschedule_id,'refund_completed','profile',
              jsonb_build_object('method','balance','automatic',true,'reason','reschedule_no_response'),
              'reschedule-no-response-refund:'||q.reschedule_id||':'||r.id||':profile'
            ),
            (
              r.user_id,r.event_id,r.id,q.reschedule_id,'refund_completed','email',
              jsonb_build_object('method','balance','automatic',true,'reason','reschedule_no_response'),
              'reschedule-no-response-refund:'||q.reschedule_id||':'||r.id||':email'
            )
          on conflict(dedupe_key) do nothing;
        end if;
      end if;
    end if;

    update public.berry_event_reschedule_responses
    set response='auto_cancelled',
        responded_at=clock_timestamp()
    where id=q.response_id;

    n:=n+1;
  end loop;

  return n;
end $$;

create or replace function public.berry_event_process_deadlines()
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  a integer;
  b integer;
begin
  a:=public.berry_event_auto_credit_refunds();
  b:=public.berry_event_expire_reschedule_responses();

  return jsonb_build_object(
    'refunds_processed',a,
    'reschedules_processed',b
  );
end $$;

create or replace function public.berry_my_event_refunds()
returns table(
  id uuid,
  registration_id uuid,
  event_id uuid,
  event_title text,
  amount numeric,
  status text,
  preference text,
  preference_deadline timestamptz,
  selected_at timestamptz,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path=''
as $$
  select
    q.id,
    q.registration_id,
    r.event_id,
    e.title,
    q.amount,
    q.status,
    q.preference,
    q.preference_deadline,
    q.selected_at,
    q.completed_at
  from public.berry_event_refund_requests q
  join public.berry_event_registrations r on r.id=q.registration_id
  join public.berry_events e on e.id=r.event_id
  where auth.uid() is not null
    and q.user_id=auth.uid()
  order by q.created_at desc,q.id
$$;

create or replace function public.berry_my_event_reschedules()
returns table(
  response_id uuid,
  event_id uuid,
  event_title text,
  old_date date,
  old_start time,
  old_end time,
  new_date date,
  new_start time,
  new_end time,
  response_deadline timestamptz,
  response text,
  responded_at timestamptz
)
language sql
stable
security definer
set search_path=''
as $$
  select
    p.id,
    s.event_id,
    e.title,
    s.old_date,
    s.old_start,
    s.old_end,
    s.new_date,
    s.new_start,
    s.new_end,
    s.response_deadline,
    p.response,
    p.responded_at
  from public.berry_event_reschedule_responses p
  join public.berry_event_reschedules s on s.id=p.reschedule_id
  join public.berry_events e on e.id=s.event_id
  where auth.uid() is not null
    and p.user_id=auth.uid()
  order by s.notified_at desc,p.id
$$;

create or replace function public.berry_admin_event_refunds()
returns table(
  refund_id uuid,
  registration_id uuid,
  event_id uuid,
  event_title text,
  user_id uuid,
  guest_name text,
  guest_contact text,
  amount numeric,
  status text,
  preference text,
  receiving_details jsonb,
  preference_deadline timestamptz,
  reconciliation_reason text,
  processed_by uuid,
  refund_reference text,
  proof_path text,
  completed_at timestamptz,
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
    q.id,
    q.registration_id,
    r.event_id,
    e.title,
    q.user_id,
    r.guest_name,
    r.guest_contact,
    q.amount,
    q.status,
    q.preference,
    q.receiving_details,
    q.preference_deadline,
    q.reconciliation_reason,
    q.processed_by,
    q.refund_reference,
    q.proof_path,
    q.completed_at,
    q.created_at
  from public.berry_event_refund_requests q
  join public.berry_event_registrations r on r.id=q.registration_id
  join public.berry_events e on e.id=r.event_id
  order by q.created_at desc,q.id;
end $$;

create or replace function public.berry_admin_event_reschedule_status(p_event uuid)
returns table(
  response_id uuid,
  reschedule_id uuid,
  version integer,
  registration_id uuid,
  user_id uuid,
  guest_name text,
  guest_contact text,
  state text,
  response text,
  response_deadline timestamptz,
  responded_at timestamptz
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
    p.id,
    s.id,
    s.version,
    r.id,
    r.user_id,
    r.guest_name,
    r.guest_contact,
    r.state,
    p.response,
    s.response_deadline,
    p.responded_at
  from public.berry_event_reschedule_responses p
  join public.berry_event_reschedules s on s.id=p.reschedule_id
  join public.berry_event_registrations r on r.id=p.registration_id
  where s.event_id=p_event
  order by s.version desc,r.created_at,r.id;
end $$;

create or replace function public.berry_claim_event_email_notifications()
returns setof public.berry_event_notifications
language sql
security definer
set search_path=''
as $$
  with chosen as (
    select id
    from public.berry_event_notifications
    where status='pending'
      and channel='email'
    order by created_at,id
    limit 10
    for update skip locked
  )
  update public.berry_event_notifications n
  set status='sending',
      claimed_at=clock_timestamp()
  from chosen c
  where n.id=c.id
    and n.status='pending'
  returning n.*
$$;

revoke all on function public.berry_save_event_draft(jsonb) from public,anon;
revoke all on function public.berry_edit_event_draft(uuid,jsonb) from public,anon;
revoke all on function public.berry_publish_event(uuid) from public,anon;
revoke all on function public.berry_rotate_event_invite(uuid) from public,anon;
revoke all on function public.berry_revoke_event_invite(uuid) from public,anon;
revoke all on function public.berry_admin_event_invite(uuid) from public,anon;
revoke all on function public.berry_invited_event(uuid) from public,anon;
revoke all on function public.berry_event_register(uuid,uuid,boolean) from public,anon;
revoke all on function public.berry_event_submit_receipt(uuid,text) from public,anon;
revoke all on function public.berry_event_pay_balance(uuid) from public,anon;
revoke all on function public.berry_event_verify_payment(uuid,boolean,text) from public,anon;
revoke all on function public.berry_event_admin_add_participant(uuid,uuid,text,text,text,numeric,text,text) from public,anon;
revoke all on function public.berry_event_admin_settle_participant(uuid,text,text) from public,anon;
revoke all on function public.berry_event_set_capacity(uuid,integer) from public,anon;
revoke all on function public.berry_event_withdraw(uuid) from public,anon;
revoke all on function public.berry_my_event_passes() from public,anon;
revoke all on function public.berry_event_cancel_facility(uuid,text) from public,anon;
revoke all on function public.berry_event_reconcile_cancelled_gcash(uuid,boolean,text) from public,anon;
revoke all on function public.berry_event_choose_refund(uuid,text,jsonb) from public,anon;
revoke all on function public.berry_event_complete_manual_refund(uuid,text,text) from public,anon;
revoke all on function public.berry_event_reschedule(uuid,date,time,time) from public,anon;
revoke all on function public.berry_event_answer_reschedule(uuid,boolean) from public,anon;
revoke all on function public.berry_event_admin_answer_guest_reschedule(uuid,boolean) from public,anon;
revoke all on function public.berry_event_auto_credit_refunds() from public,anon,authenticated;
revoke all on function public.berry_event_expire_reschedule_responses() from public,anon,authenticated;
revoke all on function public.berry_event_process_deadlines() from public,anon,authenticated;
revoke all on function public.berry_my_event_refunds() from public,anon;
revoke all on function public.berry_my_event_reschedules() from public,anon;
revoke all on function public.berry_admin_event_refunds() from public,anon;
revoke all on function public.berry_admin_event_reschedule_status(uuid) from public,anon;
revoke all on function public.berry_claim_event_email_notifications() from public,anon,authenticated;
revoke all on function public.berry_event_catalog() from public;

grant execute on function public.berry_event_catalog() to anon,authenticated;
grant execute on function public.berry_save_event_draft(jsonb) to authenticated;
grant execute on function public.berry_edit_event_draft(uuid,jsonb) to authenticated;
grant execute on function public.berry_publish_event(uuid) to authenticated;
grant execute on function public.berry_rotate_event_invite(uuid) to authenticated;
grant execute on function public.berry_revoke_event_invite(uuid) to authenticated;
grant execute on function public.berry_admin_event_invite(uuid) to authenticated;
grant execute on function public.berry_invited_event(uuid) to authenticated;
grant execute on function public.berry_event_register(uuid,uuid,boolean) to authenticated;
grant execute on function public.berry_event_submit_receipt(uuid,text) to authenticated;
grant execute on function public.berry_event_pay_balance(uuid) to authenticated;
grant execute on function public.berry_event_verify_payment(uuid,boolean,text) to authenticated;
grant execute on function public.berry_event_admin_add_participant(uuid,uuid,text,text,text,numeric,text,text) to authenticated;
grant execute on function public.berry_event_admin_settle_participant(uuid,text,text) to authenticated;
grant execute on function public.berry_event_set_capacity(uuid,integer) to authenticated;
grant execute on function public.berry_event_withdraw(uuid) to authenticated;
grant execute on function public.berry_my_event_passes() to authenticated;
grant execute on function public.berry_event_cancel_facility(uuid,text) to authenticated;
grant execute on function public.berry_event_reconcile_cancelled_gcash(uuid,boolean,text) to authenticated;
grant execute on function public.berry_event_choose_refund(uuid,text,jsonb) to authenticated;
grant execute on function public.berry_event_complete_manual_refund(uuid,text,text) to authenticated;
grant execute on function public.berry_event_reschedule(uuid,date,time,time) to authenticated;
grant execute on function public.berry_event_answer_reschedule(uuid,boolean) to authenticated;
grant execute on function public.berry_event_admin_answer_guest_reschedule(uuid,boolean) to authenticated;
grant execute on function public.berry_my_event_refunds() to authenticated;
grant execute on function public.berry_my_event_reschedules() to authenticated;
grant execute on function public.berry_admin_event_refunds() to authenticated;
grant execute on function public.berry_admin_event_reschedule_status(uuid) to authenticated;
grant execute on function public.berry_claim_event_email_notifications() to service_role;

select cron.schedule(
  'berry-event-deadline-processor',
  '* * * * *',
  $$select public.berry_event_process_deadlines();$$
);
