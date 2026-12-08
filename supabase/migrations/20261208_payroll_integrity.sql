-- Payroll integrity: paid entries are immutable, timesheet saves are atomic,
-- payroll runs snapshot the rates they were paid at, and run changes are audited.
--
-- WHY
--
-- 1. add/actions.ts saved hours by DELETE-then-INSERT without checking is_paid,
--    and the "time_entries: delete own" policy did not check it either. A user
--    re-logging an old day silently wiped hours that had already been paid.
-- 2. The "update own" policy let a user set is_paid = true on their own rows.
-- 3. DELETE + INSERT were two round-trips; a failed insert lost the old rows.
-- 4. Payslips re-read hourly_rate / fixed_salary from the CURRENT profile, so a
--    payslip downloaded after a raise disagreed with the amount actually paid.
-- 5. Deleting a payroll run was two non-atomic statements with no trail.
--
-- Apply BEFORE deploying the matching app code: the app now calls
-- save_time_entries / delete_payroll_run and the new process_employee_payroll
-- signature, and has no fallback path.

begin;

--------------------------------------------------------------------------------
-- 1. RLS: regular users may only touch their own UNPAID entries
--------------------------------------------------------------------------------

drop policy if exists "time_entries: insert own" on public.time_entries;
create policy "time_entries: insert own"
  on public.time_entries for insert to authenticated
  with check (
    (user_id = auth.uid() and coalesce(is_paid, false) = false and payroll_id is null)
    or public.is_admin()
  );

drop policy if exists "time_entries: update own" on public.time_entries;
create policy "time_entries: update own"
  on public.time_entries for update to authenticated
  using ((user_id = auth.uid() and coalesce(is_paid, false) = false) or public.is_admin())
  with check (
    (user_id = auth.uid() and coalesce(is_paid, false) = false and payroll_id is null)
    or public.is_admin()
  );

drop policy if exists "time_entries: delete own" on public.time_entries;
create policy "time_entries: delete own"
  on public.time_entries for delete to authenticated
  using ((user_id = auth.uid() and coalesce(is_paid, false) = false) or public.is_admin());

--------------------------------------------------------------------------------
-- 2. Trigger: the work recorded on a paid entry can never change (any role,
--    including service_role). Un-paying is only allowed together with detaching
--    it from its payroll run, which is what delete_payroll_run does.
--------------------------------------------------------------------------------

create or replace function public.guard_paid_time_entry()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if coalesce(old.is_paid, false) then
    if new.user_id          is distinct from old.user_id
       or new.project_id     is distinct from old.project_id
       or new.date           is distinct from old.date
       or new.duration_minutes is distinct from old.duration_minutes then
      raise exception 'Time entry % is paid and cannot be modified', old.id
        using errcode = 'P0001', hint = 'PAID_ENTRY_LOCKED';
    end if;

    if old.payroll_id is not null
       and coalesce(new.is_paid, false) = false
       and new.payroll_id is not distinct from old.payroll_id then
      raise exception 'Time entry % belongs to payroll run %; delete the run instead', old.id, old.payroll_id
        using errcode = 'P0001', hint = 'PAID_ENTRY_IN_RUN';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists time_entries_guard_paid on public.time_entries;
create trigger time_entries_guard_paid
  before update on public.time_entries
  for each row execute function public.guard_paid_time_entry();

--------------------------------------------------------------------------------
-- 3. Atomic timesheet save (replaces DELETE-then-INSERT in add/actions.ts)
--------------------------------------------------------------------------------

create or replace function public.save_time_entries(
  p_project_id uuid,
  p_dates date[],
  p_duration_minutes integer,
  p_task text default 'General Work'
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_paid_dates text;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_dates is null or coalesce(array_length(p_dates, 1), 0) = 0 then
    raise exception 'No dates provided' using errcode = '22023';
  end if;
  if p_duration_minutes is null or p_duration_minutes <= 0 or p_duration_minutes > 24 * 60 then
    raise exception 'Duration must be between 1 and 1440 minutes' using errcode = '22023';
  end if;

  select string_agg(distinct te.date::text, ', ' order by te.date::text)
    into v_paid_dates
  from public.time_entries te
  where te.user_id = v_uid
    and te.project_id = p_project_id
    and te.date = any(p_dates)
    and te.is_paid;

  if v_paid_dates is not null then
    raise exception 'Already paid: %', v_paid_dates
      using errcode = 'P0001', hint = 'PAID_ENTRY_LOCKED';
  end if;

  delete from public.time_entries te
  where te.user_id = v_uid
    and te.project_id = p_project_id
    and te.date = any(p_dates)
    and not te.is_paid;

  insert into public.time_entries (user_id, project_id, task_description, date, duration_minutes, is_paid)
  select v_uid, p_project_id, coalesce(nullif(trim(p_task), ''), 'General Work'), d, p_duration_minutes, false
  from (select distinct unnest(p_dates) as d) dates;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.save_time_entries(uuid, date[], integer, text) from public;
grant execute on function public.save_time_entries(uuid, date[], integer, text) to authenticated;

--------------------------------------------------------------------------------
-- 4. Payroll run snapshot columns + immutability
--------------------------------------------------------------------------------

alter table public.payroll
  add column if not exists user_id        uuid references public.profiles(id) on delete set null,
  add column if not exists pricing_type   text,
  add column if not exists hourly_rate    numeric,
  add column if not exists fixed_salary   numeric,
  add column if not exists exchange_rate  numeric,
  add column if not exists processed_by   uuid references public.profiles(id) on delete set null;

comment on column public.payroll.hourly_rate is 'Snapshot of profiles.hourly_rate at the time the run was paid';
comment on column public.payroll.fixed_salary is 'Snapshot of profiles.fixed_salary at the time the run was paid';
comment on column public.payroll.exchange_rate is 'Snapshot of profiles.exchange_rate at the time the run was paid';

create or replace function public.guard_paid_payroll()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.status = 'paid' and (
       new.total_amount  is distinct from old.total_amount
    or new.total_hours   is distinct from old.total_hours
    or new.user_id       is distinct from old.user_id
    or new.pricing_type  is distinct from old.pricing_type
    or new.hourly_rate   is distinct from old.hourly_rate
    or new.fixed_salary  is distinct from old.fixed_salary
    or new.exchange_rate is distinct from old.exchange_rate
    or new.status        is distinct from old.status
  ) then
    raise exception 'Payroll run % is paid and cannot be modified', old.id
      using errcode = 'P0001', hint = 'PAID_RUN_LOCKED';
  end if;
  return new;
end;
$$;

drop trigger if exists payroll_guard_paid on public.payroll;
create trigger payroll_guard_paid
  before update on public.payroll
  for each row execute function public.guard_paid_payroll();

--------------------------------------------------------------------------------
-- 5. Audit log
--------------------------------------------------------------------------------

create table if not exists public.payroll_audit (
  id          uuid primary key default uuid_generate_v4(),
  action      text not null check (action in ('run_created', 'run_deleted')),
  payroll_id  uuid,
  actor_id    uuid references public.profiles(id) on delete set null,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists payroll_audit_payroll_id_idx on public.payroll_audit (payroll_id);

alter table public.payroll_audit enable row level security;
revoke all on public.payroll_audit from anon;

drop policy if exists "payroll_audit: read admin" on public.payroll_audit;
create policy "payroll_audit: read admin"
  on public.payroll_audit for select to authenticated
  using (public.is_admin());
-- No insert/update/delete policies: rows are written only by the
-- security-definer functions below, and are append-only.

--------------------------------------------------------------------------------
-- 6. process_employee_payroll v2: verifies every entry, snapshots rates, audits
--------------------------------------------------------------------------------

drop function if exists public.process_employee_payroll(text, numeric, numeric, uuid[]);

create or replace function public.process_employee_payroll(
  p_user_id uuid,
  p_month_name text,
  p_total_hours numeric,
  p_total_amount numeric,
  p_entry_ids uuid[],
  p_actor_id uuid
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

  select pricing_type, hourly_rate, fixed_salary, exchange_rate
    into v_profile
  from public.profiles where id = p_user_id;
  if not found then
    raise exception 'Employee % not found', p_user_id;
  end if;

  -- Lock the entries so two concurrent runs cannot both claim them.
  perform 1 from public.time_entries
  where id = any(p_entry_ids)
  for update;

  insert into public.payroll (
    month_name, total_amount, total_hours, employee_count, status,
    user_id, pricing_type, hourly_rate, fixed_salary, exchange_rate, processed_by
  )
  values (
    p_month_name, round(p_total_amount), p_total_hours, 1, 'paid',
    p_user_id, v_profile.pricing_type, v_profile.hourly_rate, v_profile.fixed_salary,
    v_profile.exchange_rate, p_actor_id
  )
  returning id into v_run_id;

  update public.time_entries
  set is_paid = true, payroll_id = v_run_id
  where id = any(p_entry_ids)
    and user_id = p_user_id
    and not is_paid;

  get diagnostics v_updated = row_count;

  if v_updated <> v_expected then
    raise exception 'Expected % unpaid entries for this employee, found %', v_expected, v_updated
      using hint = 'ENTRIES_CHANGED';
  end if;

  insert into public.payroll_audit (action, payroll_id, actor_id, details)
  values ('run_created', v_run_id, p_actor_id, jsonb_build_object(
    'user_id', p_user_id,
    'month_name', p_month_name,
    'total_amount', round(p_total_amount),
    'total_hours', p_total_hours,
    'entry_count', v_updated,
    'pricing_type', v_profile.pricing_type,
    'hourly_rate', v_profile.hourly_rate,
    'fixed_salary', v_profile.fixed_salary,
    'exchange_rate', v_profile.exchange_rate
  ));

  return v_run_id;
end;
$$;

revoke all on function public.process_employee_payroll(uuid, text, numeric, numeric, uuid[], uuid) from public;
grant execute on function public.process_employee_payroll(uuid, text, numeric, numeric, uuid[], uuid) to service_role;

--------------------------------------------------------------------------------
-- 7. Atomic payroll run deletion with a full snapshot in the audit log
--------------------------------------------------------------------------------

create or replace function public.delete_payroll_run(
  p_run_id uuid,
  p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_run jsonb;
  v_entry_ids uuid[];
begin
  select to_jsonb(p) into v_run from public.payroll p where p.id = p_run_id for update;
  if v_run is null then
    raise exception 'Payroll run % not found', p_run_id;
  end if;

  select coalesce(array_agg(id), '{}') into v_entry_ids
  from public.time_entries where payroll_id = p_run_id;

  update public.time_entries
  set is_paid = false, payroll_id = null
  where payroll_id = p_run_id;

  insert into public.payroll_audit (action, payroll_id, actor_id, details)
  values ('run_deleted', p_run_id, p_actor_id, jsonb_build_object(
    'run', v_run,
    'entry_ids', to_jsonb(v_entry_ids)
  ));

  -- The paid-run guard only fires on UPDATE: deleting a run is allowed
  -- (and audited above), editing its numbers is not.
  delete from public.payroll where id = p_run_id;
end;
$$;

revoke all on function public.delete_payroll_run(uuid, uuid) from public;
grant execute on function public.delete_payroll_run(uuid, uuid) to service_role;

commit;
