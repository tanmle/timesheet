-- User-defined projects/folders for organizing 2FA entries.

begin;

create table if not exists public.totp_projects (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

alter table public.totp_projects enable row level security;
revoke all on public.totp_projects from anon;

drop policy if exists "totp_projects: own only" on public.totp_projects;
create policy "totp_projects: own only"
  on public.totp_projects for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

commit;
