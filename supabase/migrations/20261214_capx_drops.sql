-- CapX Drop: Universal clipboard, links, text, and instant file sync across devices.

begin;

create table if not exists public.capx_drops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  device_name text not null default 'Unknown',
  kind text not null default 'text' check (kind in ('text', 'link', 'image', 'file')),
  title text,
  content_text text,
  storage_path text,
  file_base64 text,
  file_name text,
  mime_type text,
  size_bytes integer not null default 0,
  burn_after_read boolean not null default false,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_capx_drops_created_at
  on public.capx_drops (created_at desc);

create index if not exists idx_capx_drops_kind_time
  on public.capx_drops (kind, created_at desc);

alter table public.capx_drops enable row level security;

drop policy if exists "capx_drops: owner or admin" on public.capx_drops;
create policy "capx_drops: owner or admin"
  on public.capx_drops for all to authenticated
  using (
    user_id = auth.uid()
    or user_id is null
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  )
  with check (
    user_id = auth.uid()
    or user_id is null
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

revoke all on public.capx_drops from anon;
grant select, insert, update, delete on public.capx_drops to authenticated;
grant all on public.capx_drops to service_role;

do $$
begin
  alter publication supabase_realtime add table public.capx_drops;
exception
  when others then null;
end $$;

commit;
