alter table public.berry_paddle_launch_delivery add column attempt_count integer not null default 0 check (attempt_count between 0 and 3);
