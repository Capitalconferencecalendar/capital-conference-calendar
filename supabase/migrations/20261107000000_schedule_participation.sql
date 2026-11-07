alter table public.user_schedule
  add column attendance_scope text check (attendance_scope in ('self', 'team')),
  add column is_sponsoring boolean not null default false,
  add column is_presenting boolean not null default false,
  add column is_taking_meetings boolean not null default false;

grant update (attendance_scope, is_sponsoring, is_presenting, is_taking_meetings)
  on public.user_schedule to authenticated;

create policy user_schedule_update_own on public.user_schedule
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
