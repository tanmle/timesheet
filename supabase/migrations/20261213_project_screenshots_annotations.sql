-- Store non-destructive vector annotations and clean base image for round-trip CapX <-> Web editing.

begin;

alter table public.project_screenshots
  add column if not exists annotations_json jsonb not null default '[]'::jsonb,
  add column if not exists base_storage_path text,
  add column if not exists base_image_base64 text;

commit;
