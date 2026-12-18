-- Disposable CI database only.
BEGIN;
DO $$
BEGIN
 BEGIN
  PERFORM public.berry_set_court_booking_enabled('00000000-0000-0000-0000-000000000001',false,true);
  RAISE EXCEPTION 'Unauthorized activation accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.courts(id,booking_enabled) VALUES ('00000000-0000-0000-0000-000000000001',true);
  RAISE EXCEPTION 'Enabled insert accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 INSERT INTO public.courts(id,booking_enabled) VALUES ('00000000-0000-0000-0000-000000000001',false);
 BEGIN
  UPDATE public.courts SET booking_enabled=true WHERE id='00000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'Release lock bypassed' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
-- Simulate an authorized administrator only inside this disposable transaction.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT ''00000000-0000-0000-0000-000000000099''::uuid';
CREATE OR REPLACE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true';
DO $$
DECLARE cid uuid := '00000000-0000-0000-0000-000000000001';
BEGIN
 BEGIN
  PERFORM public.berry_set_court_booking_enabled(cid,true,false);
  RAISE EXCEPTION 'Stale state accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN
  PERFORM public.berry_set_court_booking_enabled(cid,false,true);
  RAISE EXCEPTION 'Authorized activation bypassed release lock' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 IF public.berry_set_court_booking_enabled(cid,false,false) IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'Idempotent disabled state failed';
 END IF;
 IF (SELECT booking_enabled FROM public.courts WHERE id=cid) IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'Court state changed unexpectedly';
 END IF;
END $$;
ROLLBACK;
