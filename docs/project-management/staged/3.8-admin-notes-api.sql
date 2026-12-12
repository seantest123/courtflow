-- Additive admin-only notes API. No note text is copied or returned to non-admins.
BEGIN;
CREATE OR REPLACE FUNCTION public.berry_admin_customer_notes()
RETURNS TABLE(user_id uuid,notes text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT u.id,u.notes FROM public.users u WHERE u.is_admin IS FALSE;
END; $$;
CREATE OR REPLACE FUNCTION public.berry_admin_save_customer_note(p_user uuid,p_notes text,p_previous text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_notes IS NULL OR length(p_notes)>10000 THEN RAISE EXCEPTION 'Invalid note'; END IF;
 UPDATE public.users SET notes=p_notes WHERE id=p_user AND is_admin IS FALSE AND coalesce(notes,'')=coalesce(p_previous,'');
 RETURN FOUND;
END; $$;
REVOKE ALL ON FUNCTION public.berry_admin_customer_notes(),public.berry_admin_save_customer_note(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.berry_admin_customer_notes(),public.berry_admin_save_customer_note(uuid,text,text) TO authenticated;
COMMIT;
