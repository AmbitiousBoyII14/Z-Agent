create table if not exists public.jobs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'running',
  result jsonb,
  error text,
  updated_at timestamptz not null default now()
);
create index if not exists jobs_user_idx on public.jobs(user_id, updated_at desc);
alter table public.jobs enable row level security;
