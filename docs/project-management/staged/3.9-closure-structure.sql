-- Structural validation only. Preserve existing closure types, date-range semantics, and event-generated closures.
ALTER TABLE public.closures ADD CONSTRAINT berry_closures_valid_schedule CHECK (
  CASE WHEN type='recurring_weekly' THEN
    day_of_week IS NOT NULL AND lower(day_of_week) IN ('sunday','monday','tuesday','wednesday','thursday','friday','saturday')
  ELSE
    start_date IS NOT NULL AND (end_date IS NULL OR end_date>=start_date)
  END
  AND (type<>'partial_time' OR (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time<end_time))
);
