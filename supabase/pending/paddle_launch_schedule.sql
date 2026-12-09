-- Run only after the subscription and delivery schemas and worker are deployed in an approved environment.
-- Provision matching PADDLE_LAUNCH_WORKER_SECRET in Edge Function secrets and Vault
-- under berry_paddle_launch_worker_secret. Store the target project's HTTPS URL in
-- Vault under berry_paddle_launch_project_url. Never commit secret values.
-- Worker must remain disabled until explicit launch approval and testing.
begin;
select cron.schedule('berry-send-paddle-launch','*/5 * * * *',$job$
  -- A crashed worker may have submitted an email before losing its connection.
  -- Quarantine stale claims rather than automatically sending duplicates.
  update public.berry_paddle_launch_delivery
  set status='review'
  where status='sending' and claimed_at < now()-interval '30 minutes';
  select net.http_post(
    url := rtrim(u.decrypted_secret,'/') || '/functions/v1/berry-send-paddle-launch',
    headers := jsonb_build_object('Content-Type','application/json','x-worker-secret',s.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  )
  from vault.decrypted_secrets u cross join vault.decrypted_secrets s
  where u.name='berry_paddle_launch_project_url'
    and s.name='berry_paddle_launch_worker_secret'
    and length(s.decrypted_secret)>=32
    and u.decrypted_secret ~ '^https://[a-z0-9]+[.]supabase[.]co/?$'
    and exists(select 1 from public.berry_paddle_launch_campaign where id=1)
    and exists(select 1 from public.berry_paddle_rental_settings where id=1 and public_enabled and booking_addon_enabled)
    and exists(select 1 from public.berry_paddle_launch_delivery where status='queued');
$job$);
-- Leave inactive until explicitly approved.
select cron.alter_job(job_id := jobid, active := false)
from cron.job where jobname='berry-send-paddle-launch';
commit;
