-- Run once in Supabase SQL editor (safe to re-run)
create table if not exists profiles (id uuid primary key references auth.users on delete cascade, email text, name text, avatar text, is_admin boolean default false, banned boolean default false, created_at timestamptz default now(), last_seen timestamptz default now());
create table if not exists user_data (user_id uuid primary key references auth.users on delete cascade, data jsonb default '{}'::jsonb, updated_at timestamptz default now());
create table if not exists activity (id bigserial primary key, user_id uuid references auth.users on delete cascade, kind text, created_at timestamptz default now());
create index if not exists activity_time on activity (created_at);
alter table chats add column if not exists user_id uuid references auth.users on delete cascade;
alter table profiles enable row level security;
alter table user_data enable row level security;
alter table activity enable row level security;
alter table chats enable row level security;
alter table messages enable row level security;
alter table files enable row level security;
