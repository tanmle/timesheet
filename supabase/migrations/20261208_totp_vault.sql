-- Zero-knowledge 2FA / TOTP vault.
-- Plaintext secrets never leave the browser: only AES-256-GCM ciphertexts,
-- IVs, and PBKDF2 salts are stored in Postgres.

begin;

create table if not exists public.totp_vault_meta (
  user_id              uuid primary key references public.profiles(id) on delete cascade,
  salt                 text not null,
  verifier_ciphertext  text not null,
  verifier_iv          text not null,
  recovery_salt        text,
  recovery_ciphertext  text,
  recovery_iv          text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

alter table public.totp_vault_meta enable row level security;
revoke all on public.totp_vault_meta from anon;

drop policy if exists "totp_vault_meta: own only" on public.totp_vault_meta;
create policy "totp_vault_meta: own only"
  on public.totp_vault_meta for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.totp_entries (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  issuer         text not null,
  account_label  text not null default '',
  category       text not null default 'Work',
  ciphertext     text not null,
  iv             text not null,
  digits         integer not null default 6 check (digits in (6, 8)),
  period         integer not null default 30 check (period in (15, 30, 60)),
  algorithm      text not null default 'SHA1' check (algorithm in ('SHA1', 'SHA256', 'SHA512')),
  is_pinned      boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists totp_entries_user_idx
  on public.totp_entries (user_id, is_pinned desc, created_at desc);

alter table public.totp_entries enable row level security;
revoke all on public.totp_entries from anon;

drop policy if exists "totp_entries: own only" on public.totp_entries;
create policy "totp_entries: own only"
  on public.totp_entries for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

commit;
