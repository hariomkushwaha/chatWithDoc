create extension if not exists vector;
create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  password_hash text not null,
  created_at timestamptz default now()
);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  version int not null default 1,
  status text not null default 'processing',
  error text,
  pages int,
  created_at timestamptz default now()
);
create index if not exists documents_user_name on documents(user_id, name);

create table if not exists chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  document_id uuid not null references documents(id) on delete cascade,
  page int not null,
  idx int not null,
  content text not null,
  embedding vector(384) not null,
  tsv tsvector generated always as (to_tsvector('simple', content)) stored
);
create index if not exists chunks_user_doc on chunks(user_id, document_id, idx);
create index if not exists chunks_tsv on chunks using gin(tsv);
create index if not exists chunks_emb on chunks using hnsw (embedding vector_cosine_ops);
