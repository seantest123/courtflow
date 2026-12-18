-- Disposable CI database only, after final gate replacement.
BEGIN;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT ''00000000-0000-0000-0000-000000000099''::uuid';
CREATE OR REPLACE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true';
INSERT INTO public.courts(id,booking_enabled) VALUES ('00000000-0000-0000-0000-000000000001',false);
CREATE TEMP TABLE activation_before AS SELECT * FROM public.courts;
DO $$
DECLARE cid uuid := '00000000-0000-0000-0000-000000000001';
BEGIN
 IF public.berry_set_court_booking_enabled(cid,false,true) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Activation failed'; END IF;
 IF (SELECT booking_enabled FROM public.courts WHERE id=cid) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Activation not persisted'; END IF;
 IF public.berry_set_court_booking_enabled(cid,true,false) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Deactivation failed'; END IF;
 IF (SELECT booking_enabled FROM public.courts WHERE id=cid) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Deactivation not persisted'; END IF;
END $$;
-- Toggling must not change any other court configuration field.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.courts c JOIN activation_before b USING(id)
 WHERE (to_jsonb(c)-'booking_enabled') IS DISTINCT FROM (to_jsonb(b)-'booking_enabled')) THEN
  RAISE EXCEPTION 'Activation modified unrelated configuration';
 END IF;
END $$;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT,UPDATE ON public.courts TO authenticated;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
 BEGIN
  UPDATE public.courts SET booking_enabled=true WHERE id='00000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'Direct update bypassed guard' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
