-- Monthly spending budgets per transaction category.
--
-- MODEL
--   anon           -> no access
--   authenticated  -> admins only (public.is_admin())
--   service_role   -> full access

begin;

create table if not exists public.category_budgets (
  category text primary key,
  monthly_limit numeric not null check (monthly_limit > 0),
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.category_budgets enable row level security;

drop policy if exists "category_budgets: admin" on public.category_budgets;
create policy "category_budgets: admin"
  on public.category_budgets for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.category_budgets from anon;
grant select, insert, update, delete on public.category_budgets to authenticated;
grant all on public.category_budgets to service_role;

commit;
