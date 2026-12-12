-- Affiliate link studio configs & generated link history.
--
-- MODEL
--   anon           -> no access
--   authenticated  -> admins only (public.is_admin())
--   service_role   -> full access

begin;

create table if not exists public.affiliate_configs (
  platform text primary key check (platform in ('shopee', 'lazada')),
  mode text not null default 'direct'
    check (mode in ('direct', 'template', 'shopee_api')),
  affiliate_id text,
  custom_template text,
  default_sub_id text,
  sub_id_presets text[] not null default array['facebook', 'threads', 'tiktok', 'zalo', 'tele'],
  api_app_id text,
  api_secret text,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.affiliate_links (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('shopee', 'lazada')),
  original_url text not null,
  clean_url text not null,
  affiliate_url text not null,
  sub_id text,
  product_title text,
  product_image text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_affiliate_links_created
  on public.affiliate_links (created_at desc);

alter table public.affiliate_configs enable row level security;
alter table public.affiliate_links enable row level security;

drop policy if exists "affiliate_configs: admin" on public.affiliate_configs;
create policy "affiliate_configs: admin"
  on public.affiliate_configs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "affiliate_links: admin" on public.affiliate_links;
create policy "affiliate_links: admin"
  on public.affiliate_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.affiliate_configs from anon;
revoke all on public.affiliate_links from anon;

grant select, insert, update, delete on public.affiliate_configs to authenticated;
grant select, insert, update, delete on public.affiliate_links to authenticated;

grant all on public.affiliate_configs to service_role;
grant all on public.affiliate_links to service_role;

insert into public.affiliate_configs (platform, mode, default_sub_id)
values
  ('shopee', 'direct', 'myday'),
  ('lazada', 'template', 'myday')
on conflict (platform) do nothing;

commit;
