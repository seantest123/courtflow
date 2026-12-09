-- Apply after paddle_launch_subscriptions.sql, in test environment first.
begin;
create table public.berry_paddle_launch_campaign (
 id integer primary key check(id=1),
 confirmed_at timestamptz not null default now(),
 confirmed_by uuid not null
);
create table public.berry_paddle_launch_delivery (
 user_id uuid primary key references auth.users(id) on delete cascade,
 status text not null default 'queued' check(status in ('queued','sending','sent','skipped','review')),
 claimed_at timestamptz,
 sent_at timestamptz
);
alter table public.berry_paddle_launch_campaign enable row level security;
alter table public.berry_paddle_launch_delivery enable row level security;
revoke all on public.berry_paddle_launch_campaign, public.berry_paddle_launch_delivery from public, anon, authenticated;
grant select on public.berry_paddle_launch_campaign, public.berry_paddle_launch_delivery to authenticated;
grant select, update on public.berry_paddle_launch_delivery to service_role;
grant select on public.berry_paddle_launch_campaign to service_role;
create policy launch_campaign_admin_read on public.berry_paddle_launch_campaign for select to authenticated using (public.is_admin(auth.uid()));
create policy launch_delivery_admin_read on public.berry_paddle_launch_delivery for select to authenticated using (public.is_admin(auth.uid()));
-- Privileged implementation stays outside the exposed API schema.
create function berry_private.confirm_paddle_launch()
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not coalesce(public.is_admin(auth.uid()),false) then raise exception 'Unauthorized'; end if;
 perform 1 from public.berry_paddle_rental_settings where id=1 and public_enabled and booking_addon_enabled for update;
 if not found then raise exception 'Catalog and rental checkout must both be enabled'; end if;
 insert into public.berry_paddle_launch_campaign(id,confirmed_by) values(1,auth.uid()) on conflict do nothing;
 if not found then raise exception 'Launch already confirmed'; end if;
 insert into public.berry_paddle_launch_delivery(user_id)
 select s.user_id from public.berry_paddle_launch_subscriptions s
 join auth.users u on u.id=s.user_id
 join public.berry_email_verifications v on v.user_id=u.id
 where v.verified_at is not null and lower(v.email)=lower(u.email) and not coalesce(u.is_anonymous,false)
 and not exists (select 1 from public.berry_admin_view_test_accounts t where lower(t.email)=lower(u.email))
 on conflict do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function berry_private.confirm_paddle_launch() from public,anon,authenticated;
grant execute on function berry_private.confirm_paddle_launch() to authenticated;
create function public.berry_confirm_paddle_launch()
returns integer language sql security invoker set search_path='' as $$ select berry_private.confirm_paddle_launch(); $$;
revoke all on function public.berry_confirm_paddle_launch() from public,anon,authenticated;
grant execute on function public.berry_confirm_paddle_launch() to authenticated;
commit;
