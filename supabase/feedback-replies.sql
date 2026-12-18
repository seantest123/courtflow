-- Additive migration; apply only after review.
create table public.berry_feedback_replies (
 id uuid primary key default gen_random_uuid(),
 feedback_id uuid not null references public.berry_feedback(id),
 admin_id uuid not null,
 recipient text not null,
 message text not null check (char_length(trim(message)) between 1 and 4000),
 status text not null default 'sending' check (status in ('sending','accepted','uncertain')),
 created_at timestamptz not null default now(),
 accepted_at timestamptz,
 unique(feedback_id)
);
alter table public.berry_feedback_replies enable row level security;
revoke all on public.berry_feedback_replies from public, anon, authenticated;
grant select on public.berry_feedback_replies to authenticated;
grant select,insert,update on public.berry_feedback_replies to service_role;
create policy feedback_replies_admin_read on public.berry_feedback_replies
 for select to authenticated using (public.is_admin((select auth.uid())));
-- One response per feedback initially. Uncertain SMTP outcomes must be
-- reconciled manually before allowing another attempt.
