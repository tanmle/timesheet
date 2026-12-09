-- Enable Supabase Realtime for vault tables.
begin;

alter publication supabase_realtime add table
  public.totp_vault_meta,
  public.totp_entries,
  public.totp_projects,
  public.credential_entries,
  public.vault_shares,
  public.vault_audit;

commit;
