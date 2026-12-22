begin;
set local role postgres;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000f1', 'dev-verified@example.test', now()),
  ('00000000-0000-4000-8000-0000000000f2', 'dev-unverified@example.test', null);

set local role authenticated;
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000f1';
select throws_ok(
  $$select public.complete_development_test_registration(
    '00000000-0000-4000-8000-0000000000f1', 'dev-verified@example.test',
    'Dev', 'Tester', 'Independent', 'Advisor', null, repeat('a', 64), repeat('b', 64))$$,
  '42501', null, 'Browser role cannot create Development test access');
select throws_ok($$select count(*) from public.development_test_acknowledgments$$,
  '42501', null, 'Browser role cannot read draft acknowledgment records');

set local role service_role;
set local request.jwt.claim.role = 'service_role';
select lives_ok(
  $$select public.complete_development_test_registration(
    '00000000-0000-4000-8000-0000000000f1', 'dev-verified@example.test',
    'Dev', 'Tester', 'Independent', 'Advisor', null, repeat('a', 64), repeat('b', 64))$$,
  'Server can complete verified Development test registration');
select lives_ok(
  $$select public.complete_development_test_registration(
    '00000000-0000-4000-8000-0000000000f2', 'dev-unverified@example.test',
    'Not', 'Verified', 'Independent', 'Advisor', null, repeat('a', 64), repeat('b', 64))$$,
  'Server may stage a registration before email verification');

set local role postgres;
select ok((select not legacy_access and terms_version is null and terms_accepted_at is null
    and privacy_version is null and privacy_acknowledged_at is null
    from public.account_access where user_id = '00000000-0000-4000-8000-0000000000f1'),
  'Development test access does not fabricate binding legal acceptance or legacy access');
select is((select count(*) from public.account_legal_acceptances
    where user_id in ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f2')),
  0::bigint, 'No binding legal acceptance history is created');
select ok((select terms_version = 'draft-1.0-development-test'
    and privacy_version = 'draft-1.0-development-test'
    and acknowledged_at is not null
    from public.development_test_acknowledgments
    where user_id = '00000000-0000-4000-8000-0000000000f1'),
  'Draft acknowledgment has its own versioned record and server timestamp');
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select ok(public.account_is_active('00000000-0000-4000-8000-0000000000f1'),
  'Verified Development test account is active');
select ok(not public.account_is_active('00000000-0000-4000-8000-0000000000f2'),
  'Unverified Development test account remains blocked');
set local role postgres;
update public.account_access set status = 'suspended'
  where user_id = '00000000-0000-4000-8000-0000000000f1';
set local role service_role;
select ok(not public.account_is_active('00000000-0000-4000-8000-0000000000f1'),
  'Suspension blocks Development test access');
set local role postgres;
select throws_ok(
  $$update public.development_test_acknowledgments set terms_version = 'changed'
    where user_id = '00000000-0000-4000-8000-0000000000f1'$$,
  'P0001', 'Development test acknowledgments are immutable',
  'Draft acknowledgment history cannot be edited');
select * from finish();
rollback;
