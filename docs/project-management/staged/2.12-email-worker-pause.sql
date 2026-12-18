-- Emergency pause only. Do not reopen unauthenticated legacy senders.
BEGIN;
DO $pause$ DECLARE j bigint; BEGIN
 SELECT jobid INTO j FROM cron.job WHERE jobname='berry-send-booking-events';
 IF j IS NOT NULL THEN PERFORM cron.alter_job(j,active:=false); END IF;
END $pause$;
COMMIT;
