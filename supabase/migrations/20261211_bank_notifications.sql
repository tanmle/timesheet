-- Bank notification ingestion & normalized financial transactions.
--
-- MODEL
--   anon           -> no access
--   authenticated  -> admins only (public.is_admin())
--   service_role   -> bypasses RLS; used by POST /api/bank-notification

begin;

create table if not exists public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  bank_app text not null,
  direction text not null check (direction in ('in', 'out')),
  amount numeric not null check (amount > 0),
  currency text not null default 'VND',
  account_number text,
  balance numeric,
  description text,
  reference text,
  transaction_at timestamp with time zone,
  dedupe_key text not null unique,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.bank_notifications (
  id uuid primary key default gen_random_uuid(),
  app text not null,
  notification text not null,
  received_at timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'processed', 'ignored', 'failed', 'duplicate')),
  fingerprint text not null,
  parse_error text,
  transaction_id uuid references public.bank_transactions(id) on delete set null
);

create index if not exists idx_bank_notifications_fingerprint
  on public.bank_notifications (fingerprint);

create index if not exists idx_bank_notifications_status_created
  on public.bank_notifications (processing_status, created_at desc);

create index if not exists idx_bank_transactions_transaction_at
  on public.bank_transactions (transaction_at desc);

create index if not exists idx_bank_transactions_reference
  on public.bank_transactions (reference)
  where reference is not null;

alter table public.bank_transactions enable row level security;
alter table public.bank_notifications enable row level security;

drop policy if exists "bank_transactions: admin" on public.bank_transactions;
create policy "bank_transactions: admin"
  on public.bank_transactions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "bank_notifications: admin" on public.bank_notifications;
create policy "bank_notifications: admin"
  on public.bank_notifications for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.bank_transactions from anon;
revoke all on public.bank_notifications from anon;

grant select, insert, update, delete on public.bank_transactions to authenticated;
grant select, insert, update, delete on public.bank_notifications to authenticated;

grant all on public.bank_transactions to service_role;
grant all on public.bank_notifications to service_role;

commit;
