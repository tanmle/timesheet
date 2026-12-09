-- Atomic vault passphrase rotation (rekey) with optimistic concurrency control.
begin;

alter table public.totp_vault_meta
  add column if not exists key_version integer not null default 1;

create or replace function public.vault_rekey(p jsonb)
returns integer
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_new integer;
  r jsonb;
begin
  if v_uid is null then raise exception 'unauthorized'; end if;

  update public.totp_vault_meta set
    salt                  = p->>'salt',
    verifier_ciphertext   = p->>'verifier_ciphertext',
    verifier_iv           = p->>'verifier_iv',
    recovery_salt         = p->>'recovery_salt',
    recovery_ciphertext   = p->>'recovery_ciphertext',
    recovery_iv           = p->>'recovery_iv',
    encrypted_private_key = p->>'encrypted_private_key',
    private_key_iv        = p->>'private_key_iv',
    key_version           = key_version + 1,
    updated_at            = now()
  where user_id = v_uid
    and key_version = (p->>'expected_key_version')::int
  returning key_version into v_new;
  if v_new is null then raise exception 'vault_rekey_conflict'; end if;

  for r in select * from jsonb_array_elements(coalesce(p->'totp','[]'::jsonb)) loop
    update public.totp_entries set ciphertext = r->>'ciphertext', iv = r->>'iv', updated_at = now()
    where id = (r->>'id')::uuid and user_id = v_uid;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p->'credentials','[]'::jsonb)) loop
    update public.credential_entries set ciphertext = r->>'ciphertext', iv = r->>'iv', updated_at = now()
    where id = (r->>'id')::uuid and user_id = v_uid;
  end loop;

  -- Rollback everything if a new row was inserted between fetch and rekey
  if exists (select 1 from public.totp_entries t where t.user_id = v_uid
             and t.id not in (select (x->>'id')::uuid from jsonb_array_elements(coalesce(p->'totp','[]'::jsonb)) x))
  or exists (select 1 from public.credential_entries c where c.user_id = v_uid
             and c.id not in (select (x->>'id')::uuid from jsonb_array_elements(coalesce(p->'credentials','[]'::jsonb)) x))
  then raise exception 'vault_rekey_incomplete'; end if;

  return v_new;
end $$;

revoke all on function public.vault_rekey(jsonb) from public, anon;
grant execute on function public.vault_rekey(jsonb) to authenticated;

commit;
