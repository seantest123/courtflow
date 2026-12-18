-- Paddle rental launch subscriptions. Apply only in an approved test environment first.
begin;
create schema if not exists berry_private;
revoke all on schema berry_private from public;
grant usage on schema berry_private to authenticated;
create function berry_private.rental_email_verified()
returns boolean language sql stable security definer set search_path = ''
as $$
 select exists (
 select 1 from auth.users u
 join public.berry_email_verifications v on v.user_id = u.id
 where u.id = (select auth.uid()) and v.verified_at is not null
 and lower(v.email) = lower(u.email)
 and u.email is not null
 and not coalesce(u.is_anonymous,false)
 );
$$;
revoke all on function berry_private.rental_email_verified() from public, anon, authenticated;
grant execute on function berry_private.rental_email_verified() to authenticated;
create table public.berry_paddle_launch_subscriptions (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 subscribed_at timestamptz not null default now()
);
alter table public.berry_paddle_launch_subscriptions enable row level security;
revoke all on public.berry_paddle_launch_subscriptions from public, anon, authenticated;
grant select, delete on public.berry_paddle_launch_subscriptions to authenticated;
grant insert (user_id) on public.berry_paddle_launch_subscriptions to authenticated;
grant select on public.berry_paddle_launch_subscriptions to service_role;
create policy rental_subscription_read on public.berry_paddle_launch_subscriptions
 for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin(auth.uid())));
create policy rental_subscription_insert on public.berry_paddle_launch_subscriptions
 for insert to authenticated with check (user_id = (select auth.uid()) and (select berry_private.rental_email_verified()) and exists (select 1 from public.berry_paddle_rental_settings where id=1 and not public_enabled));
create policy rental_subscription_delete on public.berry_paddle_launch_subscriptions
 for delete to authenticated using (user_id = (select auth.uid()));
commit;
