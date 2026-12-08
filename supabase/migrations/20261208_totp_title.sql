-- Optional display title on 2FA entries (falls back to issuer when empty).

begin;

alter table public.totp_entries
  add column if not exists title text not null default '';

commit;
