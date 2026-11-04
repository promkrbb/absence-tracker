-- Teacher dashboard (2026-11-04)
-- Students opt in to being named; everyone else appears only as anonymous totals.
alter table attendance.profiles add column if not exists share_teacher boolean not null default false;

-- One teacher access code. Not readable through the API; only teacher_dashboard() checks it.
-- Change it with:  update attendance.teacher_access set code = 'NEWCODE1234', updated_at = now();
create table if not exists attendance.teacher_access (
  id int primary key default 1 check (id = 1),
  code text not null check (length(code) >= 8),
  updated_at timestamptz not null default now()
);
alter table attendance.teacher_access enable row level security;
revoke all on attendance.teacher_access from anon, authenticated;

-- Wrong code → null.
--  * everyone: section + per-subject PAST absence totals, no name/id/dates/notes, shuffled order
--  * opted-in students only: display name, photo, and the PAST dates they were absent
--  * planned (future) absences and notes are never returned
create or replace function attendance.teacher_dashboard(code text, sem text)
returns jsonb
language plpgsql
stable
security definer
set search_path = attendance, pg_temp
as $$
declare
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if not exists (select 1 from attendance.teacher_access t where t.code = teacher_dashboard.code) then
    return null;
  end if;
  return jsonb_build_object(
    'today', today,
    'students', coalesce((
      select jsonb_agg(st order by random()) from (
        select jsonb_build_object(
          'section', p.section,
          'shared', p.share_teacher,
          'named', p.display_name is not null and p.display_name <> 'Guest',
          'name', case when p.share_teacher then p.display_name end,
          'avatar', case when p.share_teacher then p.avatar end,
          'subjects', (
            select jsonb_agg(jsonb_build_object(
              'code', s.code, 'name', s.name, 'db_budget', s.budget, 'db_total', s.sem_total,
              'used', (select coalesce(sum(a.periods), 0) from attendance.absences a
                       where a.subject_id = s.id and a.the_date <= today)) order by s.sort)
            from attendance.subjects s
            where s.user_id = p.user_id and s.section = p.section and s.semester = sem),
          'dates', case when p.share_teacher then (
            select jsonb_agg(distinct a.the_date) from attendance.absences a
            join attendance.subjects s on s.id = a.subject_id
            where a.user_id = p.user_id and s.semester = sem and a.the_date <= today) end
        ) st
        from attendance.profiles p
        where exists (select 1 from attendance.subjects s where s.user_id = p.user_id and s.section = p.section and s.semester = sem)
      ) x), '[]'::jsonb),
    'byDate', coalesce((
      select jsonb_agg(jsonb_build_object('d', d, 'periods', n, 'students', k) order by d) from (
        select a.the_date d, sum(a.periods) n, count(distinct a.user_id) k
        from attendance.absences a join attendance.subjects s on s.id = a.subject_id
        join attendance.profiles p on p.user_id = a.user_id and p.section = s.section
        where s.semester = sem and a.the_date <= today
        group by a.the_date) y), '[]'::jsonb)
  );
end $$;

revoke all on function attendance.teacher_dashboard(text, text) from public;
grant execute on function attendance.teacher_dashboard(text, text) to anon, authenticated;

-- First code: random 12 chars (no look-alike letters)
insert into attendance.teacher_access (id, code)
select 1, string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
from generate_series(1, 12)
on conflict (id) do nothing;
