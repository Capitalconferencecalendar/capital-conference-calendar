begin;
set local role postgres;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000d1', 'account-a@example.test', now()),
  ('00000000-0000-4000-8000-0000000000d2', 'account-b@example.test', now()),
  ('00000000-0000-4000-8000-0000000000d3', 'unverified@example.test', null),
  ('00000000-0000-4000-8000-0000000000d4', 'direct-signup@example.test', now()),
  ('00000000-0000-4000-8000-0000000000d5', 'suspended-no-profile@example.test', now());
insert into public.account_access
  (user_id, terms_version, terms_accepted_at, privacy_version, privacy_acknowledged_at)
values
  ('00000000-0000-4000-8000-0000000000d1', 'test-terms', now(), 'test-privacy', now()),
  ('00000000-0000-4000-8000-0000000000d2', 'test-terms', now(), 'test-privacy', now()),
  ('00000000-0000-4000-8000-0000000000d3', 'test-terms', now(), 'test-privacy', now());
insert into public.account_access (user_id, status, legacy_access)
values ('00000000-0000-4000-8000-0000000000d5', 'suspended', true);
insert into public.user_schedule (user_id, event_id) values
  ('00000000-0000-4000-8000-0000000000d1', 'rec-a'),
  ('00000000-0000-4000-8000-0000000000d2', 'rec-b'),
  ('00000000-0000-4000-8000-0000000000d4', 'rec-direct');
insert into public.profiles (user_id, first_name, last_name, company, title) values
  ('00000000-0000-4000-8000-0000000000d1', 'Account', 'A', 'A Co', 'Advisor'),
  ('00000000-0000-4000-8000-0000000000d2', 'Account', 'B', 'B Co', 'Advisor');
insert into public.user_calendar_subscriptions (user_id, token) values
  ('00000000-0000-4000-8000-0000000000d1', repeat('a', 64)),
  ('00000000-0000-4000-8000-0000000000d2', repeat('b', 64));
insert into public.lists (id, user_id, name) values
  ('10000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000d1', 'A list'),
  ('10000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000d2', 'B list');
insert into public.list_events (list_id, event_id) values
  ('10000000-0000-4000-8000-0000000000d1', 'rec-a'),
  ('10000000-0000-4000-8000-0000000000d2', 'rec-b');
insert into public.saved_views (id, user_id, name, filters, filter_mode) values
  ('20000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000d1', 'A view', '{}', 'and'),
  ('20000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000d2', 'B view', '{}', 'and');
insert into public.calendar_feeds
  (user_id, feed_type, list_id, source_list_id, saved_view_id, token, config_key, filters)
values
  ('00000000-0000-4000-8000-0000000000d1', 'list', '10000000-0000-4000-8000-0000000000d1', '10000000-0000-4000-8000-0000000000d1', null, repeat('c', 64), repeat('1', 64), '{}'),
  ('00000000-0000-4000-8000-0000000000d2', 'list', '10000000-0000-4000-8000-0000000000d2', '10000000-0000-4000-8000-0000000000d2', null, repeat('d', 64), repeat('2', 64), '{}'),
  ('00000000-0000-4000-8000-0000000000d1', 'filtered', null, null, '20000000-0000-4000-8000-0000000000d1', repeat('e', 64), repeat('3', 64), '{}'),
  ('00000000-0000-4000-8000-0000000000d2', 'filtered', null, null, '20000000-0000-4000-8000-0000000000d2', repeat('f', 64), repeat('4', 64), '{}');

set local role authenticated;
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000d1';
select is((select count(*) from public.user_schedule), 1::bigint, 'A sees only A schedule');
select is((select count(*) from public.lists), 1::bigint, 'A sees only A lists');
select is((select count(*) from public.saved_views), 1::bigint, 'A sees only A saved views');
select is((select count(*) from public.profiles), 1::bigint, 'A sees only A profile');
select lives_ok(
  $$update public.profiles set first_name = 'Updated' where user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  'A can edit own professional profile'
);
with affected as (
  update public.profiles set first_name = 'Stolen'
  where user_id = '00000000-0000-4000-8000-0000000000d2' returning user_id
)
select is((select count(*) from affected), 0::bigint, 'A cannot edit B profile');
select ok(public.account_is_active('00000000-0000-4000-8000-0000000000d1'), 'A is active');
select ok(not public.account_is_active('00000000-0000-4000-8000-0000000000d2'), 'A cannot query B status');
select throws_ok(
  $$update public.account_access set status = 'suspended' where user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  '42501', null, 'A cannot change account status'
);
select throws_ok(
  $$select count(*) from public.account_legal_acceptances$$,
  '42501', null, 'Client cannot read protected legal acceptance history'
);

set local role postgres;
update public.account_access set status = 'suspended'
  where user_id = '00000000-0000-4000-8000-0000000000d1';
set local role authenticated;
select is((select count(*) from public.user_schedule), 0::bigint, 'Suspension blocks existing JWT workspace read');
select is((select count(*) from public.lists), 0::bigint, 'Suspension blocks List read');
select is((select count(*) from public.saved_views), 0::bigint, 'Suspension blocks Saved Filter Set read');
select is((select count(*) from public.profiles), 0::bigint, 'Suspension blocks profile read');
with affected as (
  update public.profiles set first_name = 'After suspension'
  where user_id = '00000000-0000-4000-8000-0000000000d1' returning user_id
)
select is((select count(*) from affected), 0::bigint, 'Suspension blocks profile edit');
with affected as (
  delete from public.profiles
  where user_id = '00000000-0000-4000-8000-0000000000d1' returning user_id
)
select is((select count(*) from affected), 0::bigint, 'Suspension blocks profile deletion');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000d5';
select throws_ok(
  $$insert into public.profiles (user_id, first_name) values ('00000000-0000-4000-8000-0000000000d5', 'Suspended')$$,
  '42501', null, 'Suspended account cannot insert another profile'
);
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000d1';
select throws_ok(
  $$insert into public.user_schedule (user_id, event_id) values ('00000000-0000-4000-8000-0000000000d1', 'rec-new')$$,
  '42501', null, 'Suspension blocks workspace write'
);

set local role anon;
set local request.jwt.claim.role = 'anon';
select is((select count(*) from public.my_schedule_feed_event_ids(repeat('a', 64))), 0::bigint,
  'Suspension blocks token-authorized Schedule feed');
select is((select count(*) from public.my_schedule_feed_event_ids(repeat('b', 64))), 1::bigint,
  'Other account Schedule feed remains available');
select is((select count(*) from public.list_calendar_feed_events(repeat('c', 64))), 0::bigint,
  'Suspension blocks List feed');
select is((select count(*) from public.list_calendar_feed_events(repeat('d', 64))), 1::bigint,
  'Other account List feed remains available');
select is((select count(*) from public.resolve_calendar_feed(repeat('e', 64))), 0::bigint,
  'Suspension blocks Filtered View feed');
select is((select count(*) from public.resolve_calendar_feed(repeat('f', 64))), 1::bigint,
  'Other account Filtered View feed remains available');

set local role postgres;
update public.account_access set status = 'active'
  where user_id = '00000000-0000-4000-8000-0000000000d1';
set local role anon;
select is((select count(*) from public.my_schedule_feed_event_ids(repeat('a', 64))), 1::bigint,
  'Reinstatement restores the same subscription token');
select is((select count(*) from public.list_calendar_feed_events(repeat('c', 64))), 1::bigint,
  'Reinstatement restores List feed');
select is((select count(*) from public.resolve_calendar_feed(repeat('e', 64))), 1::bigint,
  'Reinstatement restores Filtered View feed');

set local role authenticated;
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000d3';
select ok(not public.account_is_active('00000000-0000-4000-8000-0000000000d3'),
  'An unverified email cannot access the account');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000d4';
select ok(not public.account_is_active('00000000-0000-4000-8000-0000000000d4'),
  'Direct signup without server registration remains inactive');
select is((select count(*) from public.user_schedule), 0::bigint,
  'Direct signup cannot read workspace data');
select throws_ok(
  $$select public.complete_professional_registration('00000000-0000-4000-8000-0000000000d4', 'direct-signup@example.test', 'Direct', 'User', 'Independent', 'Advisor', null, 'terms', 'privacy', repeat('a', 64), repeat('b', 64))$$,
  '42501', null, 'Client cannot complete its own registration record'
);

set local role service_role;
set local request.jwt.claim.role = 'service_role';
select lives_ok(
  $$select public.complete_professional_registration('00000000-0000-4000-8000-0000000000d4', 'direct-signup@example.test', 'Direct', 'User', 'Independent', 'Advisor', null, 'terms-test', 'privacy-test', repeat('a', 64), repeat('b', 64))$$,
  'Server can atomically complete a verified registration'
);
set local role postgres;
select ok((select terms_accepted_at is not null and privacy_acknowledged_at is not null
  and terms_version = 'terms-test' and privacy_version = 'privacy-test'
  from public.account_access where user_id = '00000000-0000-4000-8000-0000000000d4'),
  'Legal versions and server timestamps are stored');
select is((select count(*) from public.account_legal_acceptances where user_id = '00000000-0000-4000-8000-0000000000d4'),
  1::bigint, 'Registration writes immutable legal acceptance history');
select ok((select terms_sha256 = repeat('a', 64) and privacy_sha256 = repeat('b', 64)
  from public.account_legal_acceptances where user_id = '00000000-0000-4000-8000-0000000000d4'),
  'History identifies exact accepted document checksums');
select throws_ok(
  $$update public.account_legal_acceptances set terms_version = 'changed' where user_id = '00000000-0000-4000-8000-0000000000d4'$$,
  'P0001', 'Legal acceptance history is immutable', 'History cannot be overwritten');
set local role service_role;
select ok(public.accept_account_documents('00000000-0000-4000-8000-0000000000d1', 'terms-v2', 'privacy-v2', repeat('c', 64), repeat('d', 64)),
  'Existing account can accept a newer version');
select ok(public.accept_account_documents('00000000-0000-4000-8000-0000000000d1', 'terms-v2', 'privacy-v2', repeat('c', 64), repeat('d', 64)),
  'Repeated same-version acceptance is idempotent in history');
set local role postgres;
select is((select count(*) from public.account_legal_acceptances where user_id = '00000000-0000-4000-8000-0000000000d1'),
  1::bigint, 'Repeated acceptance creates one historical row');
select ok(public.accept_account_documents('00000000-0000-4000-8000-0000000000d2', 'terms', 'privacy', null, repeat('b', 64)) is false,
  'NULL checksum is refused');
set local role authenticated;
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000d4';
select ok(public.account_is_active('00000000-0000-4000-8000-0000000000d4'),
  'Verified registration becomes active only after server completion');
select * from finish();
rollback;
