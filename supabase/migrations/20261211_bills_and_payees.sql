-- Saved bank payees & outgoing payment bills with VietQR auto-mark-paid.
--
-- MODEL
--   anon           -> no access
--   authenticated  -> admins only (public.is_admin())
--   service_role   -> bypasses RLS; used by bank notification auto-matcher

begin;

create table if not exists public.bank_payees (
  id uuid primary key default gen_random_uuid(),
  alias text not null,
  account_name text,
  bank_code text not null,
  bank_name text not null,
  account_number text not null,
  category text not null default 'other'
    check (category in ('rent', 'utilities', 'vendor', 'personal', 'other')),
  default_note text,
  is_favorite boolean not null default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_bank_payees_favorite_alias
  on public.bank_payees (is_favorite desc, alias asc);

create table if not exists public.payment_bills (
  id uuid primary key default gen_random_uuid(),
  payee_id uuid references public.bank_payees(id) on delete set null,
  title text not null,
  amount numeric not null check (amount > 0),
  bank_code text not null,
  bank_name text not null,
  account_number text not null,
  account_name text,
  transfer_note text not null,
  due_date date,
  is_recurring boolean not null default false,
  status text not null default 'unpaid'
    check (status in ('unpaid', 'paid', 'cancelled')),
  payment_code text not null unique,
  bank_transaction_id uuid references public.bank_transactions(id) on delete set null,
  paid_at timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_payment_bills_status_due
  on public.payment_bills (status, due_date asc nulls last, created_at desc);

create index if not exists idx_payment_bills_unpaid_code
  on public.payment_bills (payment_code)
  where status = 'unpaid';

alter table public.bank_payees enable row level security;
alter table public.payment_bills enable row level security;

drop policy if exists "bank_payees: admin" on public.bank_payees;
create policy "bank_payees: admin"
  on public.bank_payees for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "payment_bills: admin" on public.payment_bills;
create policy "payment_bills: admin"
  on public.payment_bills for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.bank_payees from anon;
revoke all on public.payment_bills from anon;

grant select, insert, update, delete on public.bank_payees to authenticated;
grant select, insert, update, delete on public.payment_bills to authenticated;

grant all on public.bank_payees to service_role;
grant all on public.payment_bills to service_role;

commit;
