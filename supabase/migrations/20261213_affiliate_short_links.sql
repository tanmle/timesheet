-- Add short-link support, click tracking, and per-platform short-link toggle.

begin;

alter table public.affiliate_configs
  add column if not exists use_short_link boolean not null default true;

alter table public.affiliate_links
  add column if not exists short_code text,
  add column if not exists click_count integer not null default 0;

create unique index if not exists idx_affiliate_links_short_code
  on public.affiliate_links (short_code)
  where short_code is not null;

create table if not exists public.affiliate_clicks (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.affiliate_links(id) on delete cascade,
  sub_id text,
  referer text,
  user_agent text,
  clicked_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_affiliate_clicks_link_time
  on public.affiliate_clicks (link_id, clicked_at desc);

alter table public.affiliate_clicks enable row level security;

drop policy if exists "affiliate_clicks: admin" on public.affiliate_clicks;
create policy "affiliate_clicks: admin"
  on public.affiliate_clicks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.affiliate_clicks from anon;
grant select, insert, delete on public.affiliate_clicks to authenticated;
grant all on public.affiliate_clicks to service_role;

commit;
