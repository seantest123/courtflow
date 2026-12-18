-- Serialize verification email claims without exposing auth data to clients.
BEGIN;
CREATE FUNCTION public.berry_claim_verification_email(p_user uuid,p_email text,p_hash text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v public.berry_email_verifications%rowtype; claimed_at timestamptz;
BEGIN
 IF p_user IS NULL OR p_email IS NULL OR length(p_email)>254 OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid verification request'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('berry-email-verify:'||p_user::text,0));
 SELECT * INTO v FROM public.berry_email_verifications WHERE user_id=p_user FOR UPDATE;
 IF v.verified_at IS NOT NULL AND lower(v.email)=lower(p_email) THEN RETURN 'verified'; END IF;
 claimed_at:=clock_timestamp();
 IF v.last_sent_at IS NOT NULL AND v.last_sent_at>claimed_at-interval '1 minute' THEN RETURN 'cooldown'; END IF;
 INSERT INTO public.berry_email_verifications(user_id,email,token_hash,token_expires_at,verified_at,last_sent_at)
 VALUES(p_user,lower(p_email),p_hash,claimed_at+interval '30 minutes',NULL,claimed_at)
 ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,token_hash=excluded.token_hash,token_expires_at=excluded.token_expires_at,verified_at=NULL,last_sent_at=excluded.last_sent_at;
 RETURN 'claimed';
END; $$;
REVOKE ALL ON FUNCTION public.berry_claim_verification_email(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.berry_claim_verification_email(uuid,text,text) TO service_role;
COMMIT;
