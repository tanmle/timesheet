-- Atomic payroll processing & server-side project hours aggregation.

begin;

--------------------------------------------------------------------------------
-- 1. Project hours summary (avoids fetching all time_entries rows to Node.js)
--------------------------------------------------------------------------------
create or replace function public.get_project_hours_summary()
returns table (
  project_id uuid,
  total_hours numeric
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    te.project_id,
    coalesce(sum(te.duration_minutes), 0)::numeric / 60.0 as total_hours
  from public.time_entries te
  group by te.project_id;
$$;

revoke all on function public.get_project_hours_summary() from public;
grant execute on function public.get_project_hours_summary() to authenticated, service_role;

--------------------------------------------------------------------------------
-- 2. Atomic payroll run creation + time_entries update
--------------------------------------------------------------------------------
create or replace function public.process_employee_payroll(
  p_month_name text,
  p_total_hours numeric,
  p_total_amount numeric,
  p_entry_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run_id uuid;
  v_updated_count integer;
begin
  if p_entry_ids is null or coalesce(array_length(p_entry_ids, 1), 0) = 0 then
    raise exception 'No entries provided for payroll';
  end if;

  insert into public.payroll (
    month_name,
    total_amount,
    total_hours,
    employee_count,
    status
  )
  values (
    p_month_name,
    p_total_amount,
    p_total_hours,
    1,
    'paid'
  )
  returning id into v_run_id;

  update public.time_entries
  set
    is_paid = true,
    payroll_id = v_run_id
  where id = any(p_entry_ids)
    and is_paid = false;

  get diagnostics v_updated_count = row_count;

  if v_updated_count = 0 then
    raise exception 'No unpaid entries matched the provided IDs';
  end if;

  return v_run_id;
end;
$$;

revoke all on function public.process_employee_payroll(text, numeric, numeric, uuid[]) from public;
grant execute on function public.process_employee_payroll(text, numeric, numeric, uuid[]) to service_role;

commit;
