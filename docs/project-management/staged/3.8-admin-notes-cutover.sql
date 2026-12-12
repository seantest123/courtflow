-- APPLY ONLY WITH compatible admin frontend release and verified RPCs.
BEGIN;
REVOKE SELECT,UPDATE ON public.users FROM authenticated;
REVOKE SELECT(notes),UPDATE(notes) ON public.users FROM authenticated;
GRANT SELECT(id,name,email,phone,created_at,is_admin,balance,avatar_url),UPDATE(id,name,email,phone,created_at,is_admin,balance,avatar_url) ON public.users TO authenticated;
COMMIT;
