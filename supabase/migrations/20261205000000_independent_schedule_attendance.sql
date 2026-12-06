alter table public.user_schedule
  add column is_self_attending boolean not null default false,
  add column is_team_attending boolean not null default false;

update public.user_schedule
set is_self_attending = attendance_scope = 'self',
    is_team_attending = attendance_scope = 'team'
where attendance_scope is not null;

grant update (is_self_attending, is_team_attending)
  on public.user_schedule to authenticated;
