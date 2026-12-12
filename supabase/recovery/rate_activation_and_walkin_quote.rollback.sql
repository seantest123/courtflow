begin;
set local lock_timeout='5s';
drop function public.berry_admin_walkin_multi_quoted(uuid,date,integer,integer,text,text,numeric);
alter table public.courts drop constraint berry_rate_editor_locked, drop constraint berry_rate_activation_gate, drop column rate_editing_enabled;
commit;
