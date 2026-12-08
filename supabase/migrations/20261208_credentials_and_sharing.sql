-- Credentials vault, ECDH public keys, zero-knowledge sharing, and audit log.

begin;

--------------------------------------------------------------------------------
-- 1. ECDH identity keys for zero-knowledge team sharing
--------------------------------------------------------------------------------

alter table public.totp_vault_meta
  add column if not exists public_key            text,
  add column if not exists encrypted_private_key text,
  add column if not exists private_key_iv        text;

-- Separate public-key directory so authenticated teammates can encrypt shares
-- for each other without exposing salt, verifier, or encrypted_private_key.
create table if not exists public.vault_public_keys (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  public_key text not null,
  updated_at timestamptz not null default now()
);

alter table public.vault_public_keys enable row level security;
revoke all on public.vault_public_keys from anon;

drop policy if exists "vault_public_keys: read authenticated" on public.vault_public_keys;
create policy "vault_public_keys: read authenticated"
  on public.vault_public_keys for select to authenticated
  using (true);

drop policy if exists "vault_public_keys: write own" on public.vault_public_keys;
create policy "vault_public_keys: write own"
  on public.vault_public_keys for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

--------------------------------------------------------------------------------
-- 2. Credential entries (linked 1-1 to optional totp_entries)
--------------------------------------------------------------------------------

create table if not exists public.credential_entries (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  title         text not null,
  url           text not null default '',
  category      text not null default 'General',
  ciphertext    text not null,
  iv            text not null,
  totp_entry_id uuid references public.totp_entries(id) on delete set null,
  is_pinned     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists credential_entries_user_idx
  on public.credential_entries (user_id, is_pinned desc, created_at desc);

alter table public.credential_entries enable row level security;
revoke all on public.credential_entries from anon;

drop policy if exists "credential_entries: own only" on public.credential_entries;
create policy "credential_entries: own only"
  on public.credential_entries for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

--------------------------------------------------------------------------------
-- 3. Zero-knowledge shares (encrypted per recipient via ECDH)
--------------------------------------------------------------------------------

create table if not exists public.vault_shares (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles(id) on delete cascade,
  recipient_id      uuid not null references public.profiles(id) on delete cascade,
  item_type         text not null check (item_type in ('credential', 'totp')),
  credential_id     uuid references public.credential_entries(id) on delete cascade,
  totp_entry_id     uuid references public.totp_entries(id) on delete cascade,
  title             text not null,
  url               text not null default '',
  issuer            text not null default '',
  sender_public_key text not null,
  ciphertext        text not null,
  iv                text not null,
  expires_at        timestamptz,
  created_at        timestamptz not null default now()
);

create index if not exists vault_shares_recipient_idx
  on public.vault_shares (recipient_id, created_at desc);

create index if not exists vault_shares_owner_idx
  on public.vault_shares (owner_id, created_at desc);

alter table public.vault_shares enable row level security;
revoke all on public.vault_shares from anon;

drop policy if exists "vault_shares: owner all" on public.vault_shares;
create policy "vault_shares: owner all"
  on public.vault_shares for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "vault_shares: recipient read" on public.vault_shares;
create policy "vault_shares: recipient read"
  on public.vault_shares for select to authenticated
  using (
    recipient_id = auth.uid()
    and (expires_at is null or expires_at > now())
  );

--------------------------------------------------------------------------------
-- 4. Vault audit log
--------------------------------------------------------------------------------

create table if not exists public.vault_audit (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references public.profiles(id) on delete cascade,
  actor_id     uuid not null references public.profiles(id) on delete cascade,
  action       text not null check (action in ('shared', 'revoked', 'copied_password', 'copied_totp')),
  target_title text not null,
  created_at   timestamptz not null default now()
);

create index if not exists vault_audit_owner_idx
  on public.vault_audit (owner_id, created_at desc);

alter table public.vault_audit enable row level security;
revoke all on public.vault_audit from anon;

drop policy if exists "vault_audit: owner read" on public.vault_audit;
create policy "vault_audit: owner read"
  on public.vault_audit for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists "vault_audit: actor insert" on public.vault_audit;
create policy "vault_audit: actor insert"
  on public.vault_audit for insert to authenticated
  with check (actor_id = auth.uid());

commit;
