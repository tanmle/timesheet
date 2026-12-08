-- Performance indexes and server-side dashboard hours aggregation.

begin;

create index if not exists time_entries_user_date_idx
  on public.time_entries (user_id, date);

create index if not exists time_entries_paid_project_idx
  on public.time_entries (is_paid, project_id);

create index if not exists time_entries_date_idx
  on public.time_entries (date);

create or replace function public.get_dashboard_hours_summary(
  p_today date,
  p_this_month_start date,
  p_last_month_start date,
  p_last_month_end date
)
returns table (
  hours_today numeric,
  hours_this_month numeric,
  hours_last_month numeric
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    coalesce(sum(case when date = p_today then duration_minutes else 0 end), 0)::numeric / 60.0 as hours_today,
    coalesce(sum(case when date >= p_this_month_start then duration_minutes else 0 end), 0)::numeric / 60.0 as hours_this_month,
    coalesce(sum(case when date >= p_last_month_start and date <= p_last_month_end then duration_minutes else 0 end), 0)::numeric / 60.0 as hours_last_month
  from public.time_entries
  where date >= p_last_month_start;
$$;

revoke all on function public.get_dashboard_hours_summary(date, date, date, date) from public;
grant execute on function public.get_dashboard_hours_summary(date, date, date, date) to authenticated, service_role;

commit;
