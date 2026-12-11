-- Transaction expense categories & auto-detection keyword rules.
--
-- MODEL
--   anon           -> no access
--   authenticated  -> admins only (public.is_admin())
--   service_role   -> bypasses RLS; used by webhook auto-categorizer

begin;

alter table public.bank_transactions
  add column if not exists category text not null default 'uncategorized',
  add column if not exists category_source text not null default 'auto';

alter table public.bank_transactions
  drop constraint if exists bank_transactions_category_source_check;

alter table public.bank_transactions
  add constraint bank_transactions_category_source_check
  check (category_source in ('auto', 'rule', 'manual', 'bill', 'payroll'));

create index if not exists idx_bank_transactions_category
  on public.bank_transactions (category);

create table if not exists public.transaction_category_rules (
  id uuid primary key default gen_random_uuid(),
  keyword text not null,
  match_direction text not null default 'out'
    check (match_direction in ('any', 'in', 'out')),
  category text not null,
  priority integer not null default 10,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create unique index if not exists idx_tx_cat_rules_keyword_dir
  on public.transaction_category_rules (lower(keyword), match_direction);

alter table public.transaction_category_rules enable row level security;

drop policy if exists "transaction_category_rules: admin" on public.transaction_category_rules;
create policy "transaction_category_rules: admin"
  on public.transaction_category_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.transaction_category_rules from anon;
grant select, insert, update, delete on public.transaction_category_rules to authenticated;
grant all on public.transaction_category_rules to service_role;

-- Seed common Vietnam merchant rules (idempotent)
insert into public.transaction_category_rules (keyword, match_direction, category, priority)
values
  ('shopeefood', 'out', 'food', 30),
  ('grabfood', 'out', 'food', 30),
  ('baemin', 'out', 'food', 30),
  ('highlands', 'out', 'food', 20),
  ('phuc long', 'out', 'food', 20),
  ('starbucks', 'out', 'food', 20),
  ('cong caphe', 'out', 'food', 20),
  ('circle k', 'out', 'food', 20),
  ('gs25', 'out', 'food', 20),
  ('7-eleven', 'out', 'food', 20),
  ('winmart', 'out', 'food', 20),
  ('bach hoa xanh', 'out', 'food', 20),
  ('shopee', 'out', 'shopping', 15),
  ('lazada', 'out', 'shopping', 15),
  ('tiki', 'out', 'shopping', 15),
  ('tiktok shop', 'out', 'shopping', 20),
  ('uniqlo', 'out', 'shopping', 20),
  ('xanh sm', 'out', 'transport', 20),
  ('grab', 'out', 'transport', 15),
  ('be ', 'out', 'transport', 15),
  ('petrolimex', 'out', 'transport', 20),
  ('vetc', 'out', 'transport', 20),
  ('epass', 'out', 'transport', 20),
  ('evn', 'out', 'bills', 20),
  ('dien luc', 'out', 'bills', 20),
  ('tien nha', 'out', 'bills', 20),
  ('fpt', 'out', 'bills', 15),
  ('vnpt', 'out', 'bills', 15),
  ('viettel', 'out', 'bills', 15),
  ('netflix', 'out', 'subscriptions', 20),
  ('spotify', 'out', 'subscriptions', 20),
  ('apple', 'out', 'subscriptions', 15),
  ('openai', 'out', 'subscriptions', 20),
  ('github', 'out', 'subscriptions', 20),
  ('vercel', 'out', 'subscriptions', 20),
  ('long chau', 'out', 'health', 20),
  ('pharmacity', 'out', 'health', 20),
  ('an khang', 'out', 'health', 20)
on conflict do nothing;

commit;
