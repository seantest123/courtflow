-- Apply only during approved coordinated release, after pricing validators.
-- Preserve facility maintenance and activation flags. Never overwrite a configured schedule.
BEGIN;
LOCK TABLE public.courts IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.courts WHERE name='Court 1' AND booking_enabled AND status='maintenance_booking' AND hours_start='05:00' AND hours_end='23:00' AND daily_rate_periods IS NULL AND advanced_rate_rules='[]'::jsonb)<>1 THEN
  RAISE EXCEPTION 'Primary court configuration changed; review release settings';
 END IF;
 IF (SELECT count(*) FROM public.courts WHERE name IN ('Court 2','Court 3','Court 4','Court 5') AND NOT booking_enabled)<>4 THEN
  RAISE EXCEPTION 'Expansion court configuration changed';
 END IF;
END $$;
UPDATE public.courts SET rate_editing_enabled=true WHERE name IN ('Court 1','Court 2','Court 3','Court 4','Court 5');
UPDATE public.courts SET daily_rate_periods='[{"start":5,"end":15,"rate":200},{"start":15,"end":23,"rate":250}]'::jsonb WHERE name='Court 1';
COMMIT;
