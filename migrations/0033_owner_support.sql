create table if not exists owner_support_codes (
  id text primary key,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists owner_support_codes_email_idx on owner_support_codes (email);
create index if not exists owner_support_codes_active_idx on owner_support_codes (email) where used_at is null;
