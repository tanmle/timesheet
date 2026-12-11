-- Add personal note column to bank_transactions.
begin;

alter table public.bank_transactions
  add column if not exists note text;

commit;
