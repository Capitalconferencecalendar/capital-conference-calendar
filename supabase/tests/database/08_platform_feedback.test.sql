set local role postgres;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000e1', 'feedback-a@example.test', now()),
  ('00000000-0000-4000-8000-0000000000e2', 'feedback-b@example.test', now()),
  ('00000000-0000-4000-8000-0000000000e3', 'feedback-suspended@example.test', now());
insert into public.account_access (user_id, terms_version, terms_accepted_at, privacy_version, privacy_acknowledged_at)
values
  ('00000000-0000-4000-8000-0000000000e1', 'test', now(), 'test', now()),
  ('00000000-0000-4000-8000-0000000000e2', 'test', now(), 'test', now());
insert into public.account_access (user_id, status, legacy_access)
values ('00000000-0000-4000-8000-0000000000e3', 'suspended', true);

set local role authenticated;
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000e1';
select throws_ok($$select count(*) from public.platform_feedback$$, '42501', null,
  'Client cannot read any feedback, including another account');
select throws_ok($$select count(*) from public.platform_feedback_notification$$, '42501', null,
  'Client cannot read notification state');
select throws_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000001',
  'technical_issue', 'This is a test report', 'discovery', null, false)$$,
  '42501', null, 'Client cannot invoke the feedback writer');

set local role service_role;
set local request.jwt.claim.role = 'service_role';
select lives_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000001',
  'technical_issue', 'This is a test report', 'discovery', 'rec12345678901234', false)$$,
  'Active account can submit feedback');
select is(public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000001',
  'technical_issue', 'This is a test report', 'discovery', 'rec12345678901234', false),
  (select id from public.platform_feedback where user_id = '00000000-0000-4000-8000-0000000000e1'),
  'Retry reuses the original feedback ID');
select throws_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e3', '10000000-0000-4000-8000-000000000002',
  'technical_issue', 'Suspended user report', 'workspace', null, false)$$,
  '42501', null, 'Suspended account cannot submit');
select throws_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e2', '10000000-0000-4000-8000-000000000003',
  'invalid', 'Invalid category test', 'workspace', null, false)$$,
  '23514', null, 'Database rejects unsupported categories');
select throws_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e2', '10000000-0000-4000-8000-000000000004',
  'general_feedback', 'short', 'workspace', null, false)$$,
  '23514', null, 'Database rejects short text');

set local role postgres;
select is((select count(*) from public.platform_feedback), 1::bigint, 'No duplicate or failed records persisted');
select is((select count(*) from public.platform_feedback_notification where delivery_status = 'pending_configuration'),
  1::bigint, 'Durable notification queue records undelivered feedback');
select ok((select resolution_status = 'new' and submitted_at is not null and may_contact = false
  from public.platform_feedback where user_id = '00000000-0000-4000-8000-0000000000e1'),
  'Internal status and server time use protected defaults');

set local role service_role;
set local request.jwt.claim.role = 'service_role';
select lives_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e2', '10000000-0000-4000-8000-000000000011',
  'feature_suggestion', 'A separate account report', 'market_intel', null, true)$$,
  'Second account has separate attribution');
select lives_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000012',
  'general_feedback', 'Second report for rate testing', 'workspace', null, false)$$,
  'Second account A report is accepted');
select lives_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000013',
  'general_feedback', 'Third report for rate testing', 'workspace', null, false)$$,
  'Third account A report is accepted');
select lives_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000014',
  'general_feedback', 'Fourth report for rate testing', 'workspace', null, false)$$,
  'Fourth account A report is accepted');
select lives_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000015',
  'general_feedback', 'Fifth report for rate testing', 'workspace', null, false)$$,
  'Fifth account A report is accepted');
select throws_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000016',
  'general_feedback', 'Sixth report should be denied', 'workspace', null, false)$$,
  'P0001', null, 'Rate limit rejects the sixth report in ten minutes');
select lives_ok($$select public.submit_platform_feedback(
  '00000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000001',
  'technical_issue', 'This is a test report', 'discovery', 'rec12345678901234', false)$$,
  'Idempotent retry succeeds even after rate limit is reached');

set local role postgres;
select is((select count(*) from public.platform_feedback where user_id = '00000000-0000-4000-8000-0000000000e1'),
  5::bigint, 'Rate-limited attempt was not stored');
select is((select count(*) from public.platform_feedback where user_id = '00000000-0000-4000-8000-0000000000e2'),
  1::bigint, 'Account B activity is independent');

select * from finish();
