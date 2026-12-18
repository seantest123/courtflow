select cron.schedule(
  'berry-send-event-notifications',
  '* * * * *',
  $cron$
  update public.berry_event_notifications
  set status='uncertain',
      finished_at=clock_timestamp()
  where channel='email'
    and status='sending'
    and claimed_at < clock_timestamp()-interval '15 minutes';

  select net.http_post(
    url:='https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/berry-send-event-notifications',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'x-berry-worker-secret',(
        select decrypted_secret
        from vault.decrypted_secrets
        where name='berry_confirmation_worker_secret'
      )
    ),
    body:='{}'::jsonb,
    timeout_milliseconds:=120000
  )
  where exists(
    select 1
    from public.berry_event_notifications
    where channel='email' and status='pending'
  );
  $cron$
);
