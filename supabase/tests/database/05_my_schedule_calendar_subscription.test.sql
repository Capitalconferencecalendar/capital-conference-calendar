begin;
set local role postgres;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'feed-a@example.test'),
  ('00000000-0000-4000-8000-0000000000b2', 'feed-b@example.test');
insert into public.user_schedule (user_id, event_id) values
  ('00000000-0000-4000-8000-0000000000a1', 'rec-feed-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'rec-feed-b');
insert into public.user_calendar_subscriptions (user_id) values
  ('00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-0000000000b2');

do $$ begin
  perform set_config('app.feed_a', (select token from public.user_calendar_subscriptions where user_id = '00000000-0000-4000-8000-0000000000a1'), true);
  perform set_config('app.feed_b', (select token from public.user_calendar_subscriptions where user_id = '00000000-0000-4000-8000-0000000000b2'), true);
end $$;

select ok(not has_table_privilege('anon', 'public.user_calendar_subscriptions', 'SELECT'), 'anon has no subscription table SELECT');
select ok(not has_table_privilege('anon', 'public.user_calendar_subscriptions', 'INSERT'), 'anon has no subscription table INSERT');
select ok(not has_table_privilege('anon', 'public.user_calendar_subscriptions', 'UPDATE'), 'anon has no subscription table UPDATE');
select ok(not has_table_privilege('anon', 'public.user_calendar_subscriptions', 'DELETE'), 'anon has no subscription table DELETE');
select ok(has_function_privilege('anon', 'public.my_schedule_feed_event_ids(text)', 'EXECUTE'), 'anon can use token-gated feed lookup');
select ok(not has_function_privilege('authenticated', 'public.my_schedule_feed_event_ids(text)', 'EXECUTE'), 'authenticated cannot invoke feed lookup directly');
select ok(not has_table_privilege('authenticated', 'public.user_calendar_subscriptions', 'DELETE'), 'subscription rows cannot be deleted directly');
select ok(not has_column_privilege('authenticated', 'public.user_calendar_subscriptions', 'user_id', 'UPDATE'), 'owner cannot be changed');
select ok(not has_column_privilege('authenticated', 'public.user_calendar_subscriptions', 'token', 'INSERT'), 'caller cannot choose a weak token');

set local role anon;
select throws_ok($$select * from public.user_calendar_subscriptions$$, '42501', null, 'anon cannot read tokens');
select throws_ok($$insert into public.user_calendar_subscriptions (user_id) values ('00000000-0000-4000-8000-0000000000a1')$$, '42501', null, 'anon cannot create tokens');
select is((select string_agg(event_id, ',') from public.my_schedule_feed_event_ids(current_setting('app.feed_a'))), 'rec-feed-a', 'A token returns only A schedule');
select is((select string_agg(event_id, ',') from public.my_schedule_feed_event_ids(current_setting('app.feed_b'))), 'rec-feed-b', 'B token returns only B schedule');
select is((select count(*) from public.my_schedule_feed_event_ids(repeat('0', 64))), 0::bigint, 'invalid token returns no schedule data');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000a1';
select is((select count(*) from public.user_calendar_subscriptions), 1::bigint, 'A sees only A subscription');
select is((select count(*) from public.user_calendar_subscriptions where user_id = '00000000-0000-4000-8000-0000000000b2'), 0::bigint, 'A cannot read B token');
select throws_ok($$insert into public.user_calendar_subscriptions (user_id) values ('00000000-0000-4000-8000-0000000000b2')$$, '42501', null, 'A cannot create B subscription');
with rotated as (
  update public.user_calendar_subscriptions set token = token
  where user_id = '00000000-0000-4000-8000-0000000000a1' returning token
)
select isnt((select token from rotated), current_setting('app.feed_a'), 'A token rotates to a new random value');
select is((select count(*) from public.user_calendar_subscriptions where user_id = '00000000-0000-4000-8000-0000000000b2'), 0::bigint, 'A still cannot access B after rotation');

set local role anon;
select is((select count(*) from public.my_schedule_feed_event_ids(current_setting('app.feed_a'))), 0::bigint, 'old token is revoked');
select is((select count(*) from public.my_schedule_feed_event_ids(null)), 0::bigint, 'no token yields no data');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000a1';
do $$ begin
  perform set_config('app.feed_a_new', (select token from public.user_calendar_subscriptions where user_id = '00000000-0000-4000-8000-0000000000a1'), true);
end $$;
insert into public.user_schedule (user_id, event_id) values ('00000000-0000-4000-8000-0000000000a1', 'rec-feed-a2');
set local role anon;
select is((select count(*) from public.my_schedule_feed_event_ids(current_setting('app.feed_a_new'))), 2::bigint, 'new token sees added schedule event');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000a1';
delete from public.user_schedule where user_id = '00000000-0000-4000-8000-0000000000a1' and event_id = 'rec-feed-a2';
set local role anon;
select is((select count(*) from public.my_schedule_feed_event_ids(current_setting('app.feed_a_new'))), 1::bigint, 'removed event disappears from feed');
select is((select string_agg(event_id, ',') from public.my_schedule_feed_event_ids(current_setting('app.feed_b'))), 'rec-feed-b', 'B feed stays isolated');

select * from finish();
rollback;
