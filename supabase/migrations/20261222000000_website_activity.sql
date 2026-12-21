-- Account-owned product activity. No IP, user-agent, search text, or credentials.
alter table public.profiles
  add column last_activity_at timestamptz,
  add column last_sign_in_at timestamptz;
revoke insert, update on public.profiles from authenticated;
grant insert (user_id, display_name, company, title),
  update (display_name, company, title) on public.profiles to authenticated;

create table public.website_activity (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (action in (
    'sign_in', 'visit_discovery', 'visit_market_intel', 'visit_workspace',
    'schedule_add', 'schedule_remove', 'list_create', 'list_delete',
    'list_membership_add', 'list_membership_remove', 'filter_set_create',
    'filter_set_update', 'filter_set_delete', 'conference_details_open',
    'official_link_open', 'search_used', 'filter_used'
  )),
  event_id text check (event_id is null or length(event_id) between 1 and 80),
  list_id uuid,
  saved_view_id uuid,
  category text check (category is null or category in (
    'date', 'location', 'classification', 'audience', 'access',
    'organizer', 'investment', 'quick_feed', 'multiple', 'reset'
  )),
  occurred_at timestamptz not null default now(),
  dedupe_key text check (dedupe_key is null or dedupe_key ~ '^[0-9a-f]{64}$')
);
create unique index website_activity_dedupe_idx on public.website_activity (user_id, dedupe_key)
  where dedupe_key is not null;
create index website_activity_age_idx on public.website_activity (occurred_at);
create index website_activity_owner_idx on public.website_activity (user_id, occurred_at desc);

create table public.website_activity_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_date date not null,
  action text not null,
  category text not null default '',
  request_count bigint not null default 0,
  primary key (user_id, activity_date, action, category)
);
create index website_activity_daily_age_idx on public.website_activity_daily (activity_date);

alter table public.website_activity enable row level security;
alter table public.website_activity_daily enable row level security;
revoke all on public.website_activity, public.website_activity_daily from public, anon, authenticated;

create function public.record_website_activity(
  p_user_id uuid, p_action text, p_event_id text default null,
  p_list_id uuid default null, p_saved_view_id uuid default null,
  p_category text default null, p_dedupe_key text default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_record_id bigint;
begin
  update public.profiles set last_activity_at = now(),
    last_sign_in_at = case when p_action = 'sign_in' then now() else last_sign_in_at end
  where user_id = p_user_id;

  insert into public.website_activity
    (user_id, action, event_id, list_id, saved_view_id, category, dedupe_key)
  values (p_user_id, p_action, p_event_id, p_list_id, p_saved_view_id, p_category, p_dedupe_key)
  on conflict do nothing returning id into v_record_id;
  if v_record_id is null then return false; end if;

  insert into public.website_activity_daily (user_id, activity_date, action, category, request_count)
  values (p_user_id, current_date, p_action, coalesce(p_category, ''), 1)
  on conflict (user_id, activity_date, action, category) do update
    set request_count = public.website_activity_daily.request_count + 1;

  return true;
end;
$$;
revoke all on function public.record_website_activity(uuid, text, text, uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.record_website_activity(uuid, text, text, uuid, uuid, text, text)
  to service_role;

create function public.prune_website_activity()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.website_activity where occurred_at < now() - interval '90 days';
  delete from public.website_activity_daily
    where activity_date < (now() - interval '12 months')::date;
end;
$$;
revoke all on function public.prune_website_activity() from public, anon, authenticated;
select cron.schedule('ccc-website-activity-retention', '25 3 * * *',
  'select public.prune_website_activity()');
