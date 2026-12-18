CREATE OR REPLACE FUNCTION public.berry_event_pay_balance(p_registration uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.berry_event_registrations%rowtype;
  e public.berry_events%rowtype;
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

  if r.state='held' then
    if r.expires_at<=clock_timestamp() then
      raise exception 'Payment hold unavailable';
    end if;
  elsif r.state='admin_unpaid' then
    select * into e from public.berry_events where id=r.event_id for share;
    if not found or e.status<>'published' then raise exception 'Published event required'; end if;
    if ((e.event_date+e.start_time) at time zone 'Asia/Manila')<=clock_timestamp() then
      raise exception 'Event already started';
    end if;
  else
    raise exception 'Payment unavailable';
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
end
$function$
;

CREATE OR REPLACE FUNCTION public.berry_event_prepare_admin_payment(p_registration uuid, p_agreed boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.berry_event_registrations%rowtype;
  e public.berry_events%rowtype;
  u uuid:=auth.uid();
begin
  if u is null then
    raise exception 'Login required' using errcode='42501';
  end if;
  if p_agreed is distinct from true then
    raise exception 'Agreement required';
  end if;

  select * into r
  from public.berry_event_registrations
  where id=p_registration
  for update;

  if not found or r.user_id<>u then
    raise exception 'Registration unavailable' using errcode='42501';
  end if;
  if r.state<>'admin_unpaid' then
    raise exception 'Payment unavailable';
  end if;
  if r.amount<=0 then
    raise exception 'Payment unavailable';
  end if;

  select * into e
  from public.berry_events
  where id=r.event_id
  for share;

  if not found or e.status<>'published' then
    raise exception 'Published event required';
  end if;
  if ((e.event_date+e.start_time) at time zone 'Asia/Manila')<=clock_timestamp() then
    raise exception 'Event already started';
  end if;

  update public.berry_event_registrations
  set terms_version=coalesce(terms_version,'admin-payment-v1'),
      terms_accepted_at=coalesce(terms_accepted_at,clock_timestamp())
  where id=r.id;
end
$function$
;

CREATE OR REPLACE FUNCTION public.berry_event_submit_receipt(p_registration uuid, p_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.berry_event_registrations%rowtype;
  e public.berry_events%rowtype;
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

  if r.state='held' then
    if r.expires_at<=clock_timestamp() then raise exception 'Hold unavailable'; end if;
  elsif r.state='admin_unpaid' then
    if r.terms_accepted_at is null then raise exception 'Agreement required'; end if;
    select * into e from public.berry_events where id=r.event_id for share;
    if not found or e.status<>'published' then raise exception 'Published event required'; end if;
    if ((e.event_date+e.start_time) at time zone 'Asia/Manila')<=clock_timestamp() then
      raise exception 'Event already started';
    end if;
  else
    raise exception 'Payment unavailable';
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
  if fp is null then raise exception 'Receipt fingerprint unavailable'; end if;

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
end
$function$
;

revoke all on function public.berry_event_prepare_admin_payment(uuid,boolean) from public, anon;
grant execute on function public.berry_event_prepare_admin_payment(uuid,boolean) to authenticated;
