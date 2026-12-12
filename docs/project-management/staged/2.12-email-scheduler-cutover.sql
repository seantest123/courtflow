-- REVIEW ONLY: apply after secure worker and legacy endpoints are ready.
BEGIN;
DO $cutover$
DECLARE old_job bigint;
BEGIN
 SELECT jobid INTO STRICT old_job FROM cron.job WHERE jobname='courtflow-send-reminders';
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='berry-send-booking-events') THEN RAISE EXCEPTION 'New worker already scheduled'; END IF;
 IF (SELECT count(*) FROM vault.secrets WHERE name='berry_confirmation_worker_secret')<>1 THEN RAISE EXCEPTION 'Worker secret missing or ambiguous'; END IF;
 PERFORM cron.alter_job(old_job,active:=false);
 PERFORM cron.schedule('berry-send-booking-events','* * * * *',$job$
 SELECT net.http_post(
 url:='https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/berry-send-booking-events',
 headers:=jsonb_build_object('Content-Type','application/json','x-berry-worker-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='berry_confirmation_worker_secret')),
 body:='{}'::jsonb,timeout_milliseconds:=10000
 );
 $job$);
END $cutover$;
COMMIT;
