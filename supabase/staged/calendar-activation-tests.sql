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
ROLLBACK;
