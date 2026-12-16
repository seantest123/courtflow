CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
begin
  insert into public.users (id, name, email, phone)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', 'Invited user'), new.email, '');
  return new;
end;
$function$;
