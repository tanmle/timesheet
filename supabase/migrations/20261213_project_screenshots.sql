-- CapX screenshot storage & short-link support (hybrid local + personal-timesheet projects).

begin;

create table if not exists public.project_screenshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  remote_project_id uuid references public.projects(id) on delete set null,
  project_slug text not null default 'inbox',
  project_name text not null default 'Inbox',
  short_code text not null unique,
  visibility text not null default 'unlisted' check (visibility in ('unlisted', 'private')),
  expires_at timestamp with time zone,
  storage_path text not null,
  file_name text not null,
  mime_type text not null default 'image/webp',
  size_bytes integer not null,
  width integer,
  height integer,
  note text,
  ocr_text text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_project_screenshots_slug_time
  on public.project_screenshots (project_slug, created_at desc);

create index if not exists idx_project_screenshots_remote_project
  on public.project_screenshots (remote_project_id, created_at desc)
  where remote_project_id is not null;

alter table public.project_screenshots enable row level security;

drop policy if exists "project_screenshots: owner or admin" on public.project_screenshots;
create policy "project_screenshots: owner or admin"
  on public.project_screenshots for all to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

revoke all on public.project_screenshots from anon;
grant select, insert, update, delete on public.project_screenshots to authenticated;
grant all on public.project_screenshots to service_role;

insert into storage.buckets (id, name, public)
values ('project-screenshots', 'project-screenshots', false)
on conflict (id) do nothing;

commit;
