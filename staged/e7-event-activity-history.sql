CREATE OR REPLACE FUNCTION public.berry_my_activity_history()
 RETURNS TABLE(event_type text, event_label text, event_detail text, occurred_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select x.event_type,x.event_label,x.event_detail,x.occurred_at
  from (
    select 'account_created'::text event_type,'Account created'::text event_label,null::text event_detail,(u.created_at at time zone 'UTC') occurred_at
    from public.users u where u.id=auth.uid()
    union all
    select 'email_verified'::text,'Email verified'::text,v.email::text,v.verified_at
    from public.berry_email_verifications v
    where v.user_id=auth.uid() and v.verified_at is not null
    union all
    select a.action::text,
      (case a.action when 'ban' then 'Account banned' when 'suspend' then 'Account suspended' when 'reinstate' then 'Account reinstated' when 'credit' then 'Balance credited' when 'debit' then 'Balance adjusted' when 'freeze_balance' then 'Balance frozen' when 'unfreeze_balance' then 'Balance restored' else initcap(replace(a.action,'_',' ')) end)::text,
      (case when a.action='suspend' and a.after_state->>'suspended_until' is not null then 'Until '||to_char((a.after_state->>'suspended_until')::timestamptz at time zone 'Asia/Manila','Mon DD, YYYY · HH12:MI AM') else null end)::text,
      a.created_at
    from public.berry_customer_admin_audit a where a.user_id=auth.uid()
    union all
    select 'event_registered'::text,'Event registration created'::text,e.title,r.created_at
    from public.berry_event_registrations r join public.berry_events e on e.id=r.event_id
    where r.user_id=auth.uid() and r.source='customer'
    union all
    select 'event_withdrawn'::text,'Event registration withdrawn'::text,e.title,r.withdrawn_at
    from public.berry_event_registrations r join public.berry_events e on e.id=r.event_id
    where r.user_id=auth.uid() and r.withdrawn_at is not null
  ) x order by x.occurred_at desc;
$function$
;
