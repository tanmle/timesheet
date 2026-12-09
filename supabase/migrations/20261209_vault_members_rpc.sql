-- List active/all workspace members with their ECDH public keys without requiring service-role.
begin;

create or replace function public.list_vault_members()
returns table (id uuid, full_name text, email text, status text, public_key text)
language sql security definer set search_path = public stable as $$
  select p.id, p.full_name, p.email, p.status, coalesce(k.public_key, m.public_key) as public_key
  from public.profiles p
  left join public.vault_public_keys k on k.user_id = p.id
  left join public.totp_vault_meta m on m.user_id = p.id
  where auth.uid() is not null;
$$;

revoke all on function public.list_vault_members() from public, anon;
grant execute on function public.list_vault_members() to authenticated;

commit;
