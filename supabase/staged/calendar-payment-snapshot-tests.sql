-- Disposable CI only.
BEGIN;
INSERT INTO public.berry_manual_payments(id,hours,amount,processing_fee,slot_price_snapshot) VALUES (1,ARRAY[14,15,16],721,21,'{"14":200,"15":250,"16":250}'),(2,ARRAY[14],206,6,NULL);
DO $$
BEGIN
 BEGIN
  UPDATE public.berry_manual_payments SET amount=735,processing_fee=35 WHERE id=1;
  RAISE EXCEPTION 'Historical fee changed' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Quoted slot prices are immutable' THEN RAISE; END IF; END;
 BEGIN
  INSERT INTO public.berry_manual_payments(id,hours,amount,processing_fee,slot_price_snapshot) VALUES (3,ARRAY[14,15],500,15,'{"14":200,"15":250}');
  RAISE EXCEPTION 'Incorrect total accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Quoted slot total mismatch' THEN RAISE; END IF; END;
 UPDATE public.berry_manual_payments SET status='confirmed' WHERE id IN (1,2);
 IF NOT EXISTS(SELECT 1 FROM public.berry_manual_payments WHERE id=1 AND amount=721 AND processing_fee=21 AND status='confirmed') THEN RAISE EXCEPTION 'Snapshot confirmation failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.berry_manual_payments WHERE id=2 AND amount=206 AND processing_fee=6 AND status='confirmed') THEN RAISE EXCEPTION 'Legacy confirmation failed'; END IF;
END $$;
ROLLBACK;
