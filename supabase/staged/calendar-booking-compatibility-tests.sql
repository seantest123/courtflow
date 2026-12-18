-- Disposable CI database only.
BEGIN;
INSERT INTO public.courts(id,name,booking_enabled,daily_rate_periods) VALUES
 ('00000000-0000-0000-0000-000000000001','Court 1',false,'[{"start":5,"end":15,"rate":200},{"start":15,"end":23,"rate":250}]'),
 ('00000000-0000-0000-0000-000000000002','Court 2',false,NULL);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT ''00000000-0000-0000-0000-000000000099''::uuid';
CREATE OR REPLACE FUNCTION public.is_admin(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true';
DO $$
DECLARE cid uuid := '00000000-0000-0000-0000-000000000001'; other uuid := '00000000-0000-0000-0000-000000000002'; d date := (now() AT TIME ZONE 'Asia/Manila')::date+1;
BEGIN
 PERFORM public.berry_set_court_booking_enabled(cid,false,true);
 IF public.berry_validate_booking(cid,d,ARRAY[14,15,16],'balance') IS DISTINCT FROM 700::numeric THEN RAISE EXCEPTION 'Mixed rate total incorrect'; END IF;
 BEGIN
  PERFORM public.berry_validate_booking(cid,d,ARRAY[14,15,16],'gcash',false);
  RAISE EXCEPTION 'Unconfigured method accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Use configured payment channel checkout' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.berry_validate_booking(other,d,ARRAY[14],'balance');
  RAISE EXCEPTION 'Disabled court accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Court unavailable' THEN RAISE; END IF; END;
 INSERT INTO public.booking_slots VALUES(cid,d,'booked','14:00','15:00');
 PERFORM public.berry_set_court_booking_enabled(cid,true,false);
 IF NOT EXISTS(SELECT 1 FROM public.booking_slots WHERE court_id=cid AND status='booked') THEN RAISE EXCEPTION 'Existing booking lost'; END IF;
 BEGIN
  PERFORM public.berry_validate_booking(cid,d,ARRAY[15],'balance',false);
  RAISE EXCEPTION 'Disabled court accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Court unavailable' THEN RAISE; END IF; END;
END $$;
ROLLBACK;
