-- Tested in rollback-only transactions. Apply only after shared-backend approval.
BEGIN;
DROP POLICY "Anyone can view booking slots" ON public.booking_slots;
ALTER POLICY "Admins can view all booking_slots" ON public.booking_slots TO authenticated;
CREATE POLICY "Customers can view own booking slots" ON public.booking_slots FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.bookings b WHERE b.id=booking_id AND b.user_id=auth.uid()));
COMMIT;
-- Rollback: drop the new customer policy, restore admin policy TO public,
-- and recreate "Anyone can view booking slots" FOR SELECT TO public USING (true).
