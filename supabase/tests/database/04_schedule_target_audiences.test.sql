begin;
set local role postgres;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000e1', 'meeting-a@example.test'),
  ('00000000-0000-4000-8000-0000000000e2', 'meeting-b@example.test');
insert into public.user_schedule (user_id, event_id) values
  ('00000000-0000-4000-8000-0000000000e1', 'rec-meeting-a'),
  ('00000000-0000-4000-8000-0000000000e2', 'rec-meeting-b');

select is((select target_audiences from public.user_schedule where event_id = 'rec-meeting-a'), '{}'::text[], 'Existing rows default to no meeting targets');
select ok(not has_table_privilege('authenticated', 'public.user_schedule', 'UPDATE'), 'No broad table update grant');
select ok(has_column_privilege('authenticated', 'public.user_schedule', 'target_audiences', 'UPDATE'), 'Authenticated user can update target audiences column');
select ok(not has_column_privilege('anon', 'public.user_schedule', 'target_audiences', 'UPDATE'), 'Anonymous user cannot update target audiences');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000e1';
select lives_ok($$update public.user_schedule set target_audiences = array['public_companies', 'investors'], attendance_scope = 'self', is_taking_meetings = true where event_id = 'rec-meeting-a'$$, 'A can save meeting targets with participation');
select is((select target_audiences from public.user_schedule where event_id = 'rec-meeting-a'), array['public_companies', 'investors']::text[], 'A reads both saved targets');
select is((select attendance_scope from public.user_schedule where event_id = 'rec-meeting-a'), 'self', 'Existing attendance is preserved');
with affected as (update public.user_schedule set target_audiences = array['investors'] where event_id = 'rec-meeting-b' returning id)
select is((select count(*) from affected), 0::bigint, 'A cannot update B meeting targets');
select throws_ok($$update public.user_schedule set target_audiences = array['invalid'] where event_id = 'rec-meeting-a'$$, '23514', null, 'Unknown audience is rejected');
select throws_ok($$update public.user_schedule set target_audiences = array['investors', null] where event_id = 'rec-meeting-a'$$, '23514', null, 'Null array element is rejected');
select throws_ok($$update public.user_schedule set target_audiences = null where event_id = 'rec-meeting-a'$$, '23502', null, 'Null audience array is rejected');
select lives_ok($$update public.user_schedule set target_audiences = '{}'::text[] where event_id = 'rec-meeting-a'$$, 'A may clear meeting targets');

set local role anon;
select throws_ok($$update public.user_schedule set target_audiences = array['investors'] where event_id = 'rec-meeting-a'$$, '42501', null, 'Anonymous update is denied');

select * from finish();
rollback;
