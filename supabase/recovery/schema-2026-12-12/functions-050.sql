-- Reference only; not a complete restore script.
CREATE OR REPLACE FUNCTION public.is_admin(uid uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select u.is_admin from public.users u where u.id = uid), false);
$function$;
