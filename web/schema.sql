create table chats (id uuid primary key default gen_random_uuid(), title text, status text default 'idle', created_at timestamptz default now());
create table messages (id bigserial primary key, chat_id uuid references chats(id) on delete cascade, role text, content text, tool_calls jsonb, tool_call_id text, created_at timestamptz default now());
create table files (id bigserial primary key, chat_id uuid references chats(id) on delete cascade, name text, content text, created_at timestamptz default now());
