begin;
set local role postgres;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000f1', 'attendance-a@example.test'),
  ('00000000-0000-4000-8000-0000000000f2', 'attendance-b@example.test');
insert into public.user_schedule (user_id, event_id, is_sponsoring, target_audiences) values
  ('00000000-0000-4000-8000-0000000000f1', 'rec-attendance-a', true, array['investors']),
  ('00000000-0000-4000-8000-0000000000f2', 'rec-attendance-b', false, '{}');

select is((select is_self_attending from public.user_schedule where event_id = 'rec-attendance-a'), false, 'Self attendance defaults off');
select is((select is_team_attending from public.user_schedule where event_id = 'rec-attendance-a'), false, 'Team attendance defaults off');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000f1';
select ok(has_column_privilege('authenticated', 'public.user_schedule', 'is_self_attending', 'UPDATE'), 'Self attendance is updateable');
select ok(has_column_privilege('authenticated', 'public.user_schedule', 'is_team_attending', 'UPDATE'), 'Team attendance is updateable');
select lives_ok($$update public.user_schedule set is_self_attending = true where event_id = 'rec-attendance-a'$$, 'A can select self independently');
select lives_ok($$update public.user_schedule set is_team_attending = true where event_id = 'rec-attendance-a'$$, 'A can also select team');
select is((select is_self_attending from public.user_schedule where event_id = 'rec-attendance-a'), true, 'Self remains selected');
select is((select is_team_attending from public.user_schedule where event_id = 'rec-attendance-a'), true, 'Team is selected simultaneously');
select lives_ok($$update public.user_schedule set is_self_attending = false where event_id = 'rec-attendance-a'$$, 'A can deselect self without changing team');
select is((select is_team_attending from public.user_schedule where event_id = 'rec-attendance-a'), true, 'Team remains selected');
select is((select is_sponsoring from public.user_schedule where event_id = 'rec-attendance-a'), true, 'Existing involvement remains unchanged');
select is((select target_audiences from public.user_schedule where event_id = 'rec-attendance-a'), array['investors'], 'Existing targets remain unchanged');
with affected as (update public.user_schedule set is_self_attending = true where event_id = 'rec-attendance-b' returning id)
select is((select count(*) from affected), 0::bigint, 'A cannot update B attendance');

set local role anon;
select ok(not has_column_privilege('anon', 'public.user_schedule', 'is_self_attending', 'UPDATE'), 'Anonymous cannot update self attendance');
select ok(not has_column_privilege('anon', 'public.user_schedule', 'is_team_attending', 'UPDATE'), 'Anonymous cannot update team attendance');

select * from finish();
rollback;
