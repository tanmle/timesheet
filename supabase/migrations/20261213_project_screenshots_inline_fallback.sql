-- Allow inline base64 fallback when Supabase Storage filesystem lacks xattr support.

begin;

alter table public.project_screenshots
  add column if not exists image_base64 text;

alter table public.project_screenshots
  alter column storage_path drop not null;

commit;
