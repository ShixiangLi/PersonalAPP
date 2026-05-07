create table workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null,
  created_at timestamptz default now()
);

create table entries (
  id text primary key,
  workspace_id uuid not null references workspaces(id),
  user_id uuid not null,
  type text not null check (type in ('memo', 'project', 'research', 'daily', 'bookkeeping')),
  title text not null,
  summary text not null,
  content_md text,
  payload jsonb not null default '{}',
  tags text[] not null default '{}',
  confidence numeric not null default 0,
  occurred_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index entries_workspace_created_idx on entries (workspace_id, created_at desc);
create index entries_type_idx on entries (workspace_id, type);
create index entries_payload_gin_idx on entries using gin (payload);

alter table entries replica identity full;

create or replace function touch_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger entries_touch_updated_at
before update on entries
for each row execute function touch_updated_at();

create table tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  entry_id text references entries(id) on delete cascade,
  title text not null,
  status text not null default 'todo',
  priority text,
  due_at timestamptz,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table document_pages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  entry_id text references entries(id) on delete cascade,
  path text not null,
  status text not null default 'draft',
  owner_id uuid,
  properties jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, path)
);

create table document_blocks (
  id text primary key,
  workspace_id uuid not null references workspaces(id),
  page_id uuid not null references document_pages(id) on delete cascade,
  parent_block_id text references document_blocks(id) on delete cascade,
  sort_order integer not null,
  type text not null,
  content jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index document_blocks_page_order_idx on document_blocks (page_id, sort_order);

create table document_changes (
  id text primary key,
  workspace_id uuid not null references workspaces(id),
  page_id uuid not null references document_pages(id) on delete cascade,
  actor_type text not null check (actor_type in ('user', 'agent')),
  summary text not null,
  patch jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  entry_id text references entries(id) on delete cascade,
  amount numeric not null,
  currency text not null default 'CNY',
  direction text not null check (direction in ('income', 'expense')),
  category text not null,
  subcategory text,
  occurred_at timestamptz not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table agent_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  user_id uuid not null,
  input text not null,
  intent text,
  model text not null default 'mock-router-v1',
  status text not null default 'completed',
  trace jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table agent_file_operations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  agent_run_id uuid references agent_runs(id) on delete set null,
  page_id uuid references document_pages(id) on delete cascade,
  operation text not null check (operation in ('create_page', 'append_blocks', 'rewrite_blocks', 'update_properties')),
  input_instruction text not null,
  patch jsonb not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  applied_at timestamptz
);

create extension if not exists vector;

create table entry_embeddings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  entry_id text references entries(id) on delete cascade,
  chunk text not null,
  embedding vector(1536),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

do $$
begin
  alter publication supabase_realtime add table entries;
exception
  when duplicate_object then null;
end $$;

-- Personal single-user mode:
-- Keep RLS disabled while you are the only user and the anon key is private in your own clients.
-- For a safer personal setup, enable Supabase Auth and uncomment the policies below.
--
-- alter table workspaces enable row level security;
-- alter table entries enable row level security;
--
-- create policy "personal workspace read"
-- on workspaces for select
-- using (owner_id = auth.uid());
--
-- create policy "personal workspace write"
-- on workspaces for all
-- using (owner_id = auth.uid())
-- with check (owner_id = auth.uid());
--
-- create policy "personal entries read"
-- on entries for select
-- using (
--   exists (
--     select 1 from workspaces
--     where workspaces.id = entries.workspace_id
--     and workspaces.owner_id = auth.uid()
--   )
-- );
--
-- create policy "personal entries write"
-- on entries for all
-- using (
--   exists (
--     select 1 from workspaces
--     where workspaces.id = entries.workspace_id
--     and workspaces.owner_id = auth.uid()
--   )
-- )
-- with check (
--   exists (
--     select 1 from workspaces
--     where workspaces.id = entries.workspace_id
--     and workspaces.owner_id = auth.uid()
--   )
-- );
