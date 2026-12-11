-- Auto-mark-paid support for VietQR payroll runs.
--
-- Adds:
--   - payroll.payment_code (unique short code embedded in VietQR transfer note)
--   - payroll.bank_transaction_id (nullable FK to bank_transactions)
--   - 'pending_payment' status on payroll
--   - create_pending_payroll() RPC (reserves time_entries while awaiting VCB transfer)
--   - confirm_payroll_payment() RPC (atomically marks payroll + time_entries as paid)

begin;

alter table public.payroll
  add column if not exists payment_code text unique,
  add column if not exists bank_transaction_id uuid references public.bank_transactions(id) on delete set null;

alter table public.payroll
  drop constraint if exists payroll_status_check;

alter table public.payroll
  add constraint payroll_status_check
  check (status in ('draft', 'pending_payment', 'processed', 'paid'));

create index if not exists idx_payroll_pending_payment_code
  on public.payroll (payment_code)
  where status = 'pending_payment' and payment_code is not null;

create or replace function public.create_pending_payroll(
  p_user_id uuid,
  p_month_name text,
  p_total_hours numeric,
  p_total_amount numeric,
  p_entry_ids uuid[],
  p_actor_id uuid,
  p_payment_code text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run_id uuid;
  v_expected integer;
  v_updated integer;
  v_profile record;
begin
  v_expected := coalesce(array_length(p_entry_ids, 1), 0);
  if v_expected = 0 then
    raise exception 'No entries provided for payroll';
  end if;
  if p_total_amount is null or p_total_amount < 0 then
    raise exception 'Invalid payroll amount';
  end if;
  if p_payment_code is null or length(trim(p_payment_code)) = 0 then
    raise exception 'Payment code is required';
  end if;

  select pricing_type, hourly_rate, fixed_salary, exchange_rate
    into v_profile
  from public.profiles where id = p_user_id;
  if not found then
    raise exception 'Employee % not found', p_user_id;
  end if;

  perform 1 from public.time_entries
  where id = any(p_entry_ids)
  for update;

  insert into public.payroll (
    month_name, total_amount, total_hours, employee_count, status,
    user_id, pricing_type, hourly_rate, fixed_salary, exchange_rate,
    processed_by, payment_code
  )
  values (
    p_month_name, round(p_total_amount), p_total_hours, 1, 'pending_payment',
    p_user_id, v_profile.pricing_type, v_profile.hourly_rate, v_profile.fixed_salary,
    v_profile.exchange_rate, p_actor_id, upper(trim(p_payment_code))
  )
  returning id into v_run_id;

  update public.time_entries
  set payroll_id = v_run_id
  where id = any(p_entry_ids)
    and user_id = p_user_id
    and not is_paid
    and payroll_id is null;

  get diagnostics v_updated = row_count;

  if v_updated <> v_expected then
    raise exception 'Expected % available unpaid entries for this employee, found %', v_expected, v_updated
      using hint = 'ENTRIES_CHANGED';
  end if;

  insert into public.payroll_audit (action, payroll_id, actor_id, details)
  values ('run_pending_created', v_run_id, p_actor_id, jsonb_build_object(
    'user_id', p_user_id,
    'month_name', p_month_name,
    'total_amount', round(p_total_amount),
    'total_hours', p_total_hours,
    'entry_count', v_updated,
    'payment_code', upper(trim(p_payment_code))
  ));

  return v_run_id;
end;
$$;

revoke all on function public.create_pending_payroll(uuid, text, numeric, numeric, uuid[], uuid, text) from public;
grant execute on function public.create_pending_payroll(uuid, text, numeric, numeric, uuid[], uuid, text) to service_role;

create or replace function public.confirm_payroll_payment(
  p_run_id uuid,
  p_transaction_id uuid default null,
  p_actor_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run record;
  v_updated integer;
begin
  select id, status, user_id, month_name, total_amount, payment_code
    into v_run
  from public.payroll
  where id = p_run_id
  for update;

  if not found then
    raise exception 'Payroll run % not found', p_run_id;
  end if;

  -- Idempotent: if already paid, do not fail or double-audit.
  if v_run.status = 'paid' then
    return false;
  end if;

  if v_run.status not in ('pending_payment', 'draft', 'processed') then
    raise exception 'Payroll run % cannot be confirmed from status %', p_run_id, v_run.status;
  end if;

  update public.payroll
  set status = 'paid',
      bank_transaction_id = coalesce(p_transaction_id, bank_transaction_id)
  where id = p_run_id;

  update public.time_entries
  set is_paid = true
  where payroll_id = p_run_id
    and not is_paid;

  get diagnostics v_updated = row_count;

  insert into public.payroll_audit (action, payroll_id, actor_id, details)
  values (
    case when p_transaction_id is not null then 'auto_marked_paid' else 'manual_marked_paid' end,
    p_run_id,
    p_actor_id,
    jsonb_build_object(
      'transaction_id', p_transaction_id,
      'payment_code', v_run.payment_code,
      'total_amount', v_run.total_amount,
      'entries_marked_paid', v_updated
    )
  );

  return true;
end;
$$;

revoke all on function public.confirm_payroll_payment(uuid, uuid, uuid) from public;
grant execute on function public.confirm_payroll_payment(uuid, uuid, uuid) to service_role;

commit;
