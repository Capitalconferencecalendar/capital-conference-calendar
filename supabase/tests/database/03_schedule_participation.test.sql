begin;
set local role postgres;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000d1', 'participation-a@example.test'),
  ('00000000-0000-4000-8000-0000000000d2', 'participation-b@example.test');
insert into public.user_schedule (user_id, event_id) values
  ('00000000-0000-4000-8000-0000000000d1', 'rec-participation-a'),
  ('00000000-0000-4000-8000-0000000000d2', 'rec-participation-b');

select is((select attendance_scope from public.user_schedule where event_id = 'rec-participation-a'), null::text, 'Existing schedule attendance remains unset');
select is((select is_sponsoring from public.user_schedule where event_id = 'rec-participation-a'), false, 'Participation flags default to false');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000d1';
select ok(has_column_privilege('authenticated', 'public.user_schedule', 'attendance_scope', 'UPDATE'), 'Attendance is updateable');
select ok(has_column_privilege('authenticated', 'public.user_schedule', 'is_sponsoring', 'UPDATE'), 'Sponsoring is updateable');
select ok(has_column_privilege('authenticated', 'public.user_schedule', 'is_presenting', 'UPDATE'), 'Presenting is updateable');
select ok(has_column_privilege('authenticated', 'public.user_schedule', 'is_taking_meetings', 'UPDATE'), 'Meetings is updateable');
select ok(not has_column_privilege('authenticated', 'public.user_schedule', 'user_id', 'UPDATE'), 'Ownership is not updateable');
select ok(not has_column_privilege('authenticated', 'public.user_schedule', 'event_id', 'UPDATE'), 'Event ID is not updateable');
select lives_ok($$update public.user_schedule set attendance_scope = 'self', is_sponsoring = true, is_taking_meetings = true where event_id = 'rec-participation-a'$$, 'A can edit A participation');
select is((select attendance_scope from public.user_schedule where event_id = 'rec-participation-a'), 'self', 'Edited attendance is readable');
select lives_ok($$update public.user_schedule set attendance_scope = 'team', is_presenting = true where event_id = 'rec-participation-a'$$, 'A can change attendance and combine flags');
with affected as (update public.user_schedule set is_sponsoring = true where event_id = 'rec-participation-b' returning id)
select is((select count(*) from affected), 0::bigint, 'A cannot update B participation');
select throws_ok($$update public.user_schedule set event_id = 'changed' where event_id = 'rec-participation-a'$$, '42501', null, 'A cannot change an Airtable event ID');
select throws_ok($$update public.user_schedule set attendance_scope = 'other' where event_id = 'rec-participation-a'$$, '23514', null, 'Invalid attendance scope is rejected');
select throws_ok($$update public.user_schedule set is_presenting = null where event_id = 'rec-participation-a'$$, '23502', null, 'Participation flags cannot be null');

set local role anon;
select ok(not has_column_privilege('anon', 'public.user_schedule', 'attendance_scope', 'UPDATE'), 'Anonymous cannot update attendance');
select throws_ok($$update public.user_schedule set is_sponsoring = true where event_id = 'rec-participation-a'$$, '42501', null, 'Anonymous cannot change participation');

select * from finish();
rollback;
