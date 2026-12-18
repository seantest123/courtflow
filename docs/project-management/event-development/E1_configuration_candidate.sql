-- E1 additive configuration; existing publication and draft RPCs remain compatible.
begin;
alter table public.berry_events
 add column visibility text not null default 'public' check (visibility in ('public','private','unlisted','hidden')),
 add column registration_access text not null default 'disabled' check (registration_access in ('public','invitation','admin_only','disabled')),
 add column registration_deadline timestamptz,
 alter column capacity set default 10;
update public.berry_events set registration_access=case when registration_mode='announcement' then 'disabled' else 'public' end;
alter table public.berry_events add constraint berry_event_deadline_check check (registration_deadline is null or registration_deadline <= ((event_date+start_time) at time zone 'Asia/Manila'));
alter table public.berry_events add constraint berry_event_private_access_check check (visibility='public' or registration_access in ('invitation','admin_only','disabled'));
-- Private details are not exposed by the existing table API. A separate safe catalog projection is required before customer release.
alter policy berry_events_public_read on public.berry_events using (visibility='public' and status in ('published','completed'));
commit;
