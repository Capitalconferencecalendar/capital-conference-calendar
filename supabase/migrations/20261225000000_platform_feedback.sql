-- Server-owned feedback and notification queue. No browser roles can read or write either table.
create table public.platform_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete restrict,
  request_id uuid not null,
  submitted_at timestamptz not null default now(),
  category text not null check (category in (
    'feature_suggestion', 'technical_issue', 'incorrect_conference_information',
    'missing_conference', 'general_feedback'
  )),
  message text not null check (length(btrim(message)) between 10 and 4000),
  section text not null check (section in ('discovery', 'market_intel', 'workspace')),
  event_id text check (event_id is null or event_id ~ '^rec[A-Za-z0-9]{14}$'),
  may_contact boolean not null default false,
  resolution_status text not null default 'new' check (resolution_status in ('new', 'reviewing', 'resolved', 'closed')),
  unique (user_id, request_id)
);
create index platform_feedback_owner_time_idx on public.platform_feedback (user_id, submitted_at desc);
create index platform_feedback_status_time_idx on public.platform_feedback (resolution_status, submitted_at desc);
alter table public.platform_feedback enable row level security;
revoke all on public.platform_feedback from public, anon, authenticated;

create table public.platform_feedback_notification (
  feedback_id uuid primary key references public.platform_feedback (id) on delete cascade,
  delivery_status text not null default 'pending_configuration'
    check (delivery_status in ('pending_configuration', 'pending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz,
  last_error_code text
);
alter table public.platform_feedback_notification enable row level security;
revoke all on public.platform_feedback_notification from public, anon, authenticated;

create function public.submit_platform_feedback(
  p_user_id uuid, p_request_id uuid, p_category text, p_message text,
  p_section text, p_event_id text, p_may_contact boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if (select auth.role()) <> 'service_role' or not ccc_private.account_active(p_user_id) then
    raise exception 'Feedback unavailable' using errcode = '42501';
  end if;
  -- Serialize this account's submissions so concurrent requests cannot evade the rate limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
  select id into v_id from public.platform_feedback
    where user_id = p_user_id and request_id = p_request_id;
  if v_id is not null then return v_id; end if;
  if (select count(*) from public.platform_feedback
      where user_id = p_user_id and submitted_at > now() - interval '10 minutes') >= 5
    or (select count(*) from public.platform_feedback
      where user_id = p_user_id and submitted_at > now() - interval '1 day') >= 20 then
    raise exception 'Feedback rate limit' using errcode = 'P0001';
  end if;
  insert into public.platform_feedback
    (user_id, request_id, category, message, section, event_id, may_contact)
  values (p_user_id, p_request_id, p_category, p_message, p_section, p_event_id, p_may_contact)
  returning id into v_id;
  insert into public.platform_feedback_notification (feedback_id) values (v_id);
  return v_id;
end;
$$;
revoke all on function public.submit_platform_feedback(uuid, uuid, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.submit_platform_feedback(uuid, uuid, text, text, text, text, boolean)
  to service_role;
