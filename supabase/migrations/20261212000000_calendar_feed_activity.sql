-- Account-owned filtered feeds are bearer capabilities. Only the owner can
-- manage a feed; anonymous readers can resolve a valid token to its filters.
create table public.calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  saved_view_id uuid references public.saved_views (id) on delete restrict,
  feed_type text not null default 'filtered' check (feed_type = 'filtered'),
  contract_version integer not null default 1 check (contract_version = 1),
  token text not null unique default (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ) check (token ~ '^[0-9a-f]{64}$'),
  config_key text not null check (config_key ~ '^[0-9a-f]{64}$'),
  name text not null default 'Capital Conference Calendar' check (length(name) between 1 and 120),
  filters jsonb not null check (jsonb_typeof(filters) = 'object'),
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (id, user_id)
);

create unique index calendar_feeds_active_config_idx
  on public.calendar_feeds (user_id, config_key) where revoked_at is null;
create index calendar_feeds_saved_view_idx on public.calendar_feeds (saved_view_id)
  where saved_view_id is not null;

alter table public.user_calendar_subscriptions add column revoked_at timestamptz;
alter table public.user_calendar_subscriptions add column id uuid not null default gen_random_uuid();
create unique index user_calendar_subscriptions_id_idx on public.user_calendar_subscriptions (id);
grant update (revoked_at) on public.user_calendar_subscriptions to authenticated;
drop function public.my_schedule_feed_event_ids(text);
create function public.my_schedule_feed_event_ids(p_token text)
returns table (event_id text, feed_id uuid)
language sql stable security definer set search_path = '' as $$
  select schedule.event_id, subscription.id
  from public.user_calendar_subscriptions as subscription
  left join public.user_schedule as schedule on schedule.user_id = subscription.user_id
  where length(p_token) = 64 and subscription.token = p_token
    and subscription.revoked_at is null
  order by schedule.created_at, schedule.event_id;
$$;
revoke all on function public.my_schedule_feed_event_ids(text) from public, anon, authenticated;
grant execute on function public.my_schedule_feed_event_ids(text) to anon;

create function public.calendar_feed_saved_view_owner()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.saved_view_id is not null and not exists (
    select 1 from public.saved_views
    where id = new.saved_view_id and user_id = new.user_id
  ) then
    raise exception 'Saved Filter Set must belong to feed owner';
  end if;
  return new;
end;
$$;
create trigger calendar_feed_saved_view_owner_check
before insert or update of saved_view_id, user_id on public.calendar_feeds
for each row execute function public.calendar_feed_saved_view_owner();

alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from public, anon, authenticated;
grant select, insert on public.calendar_feeds to authenticated;
grant update (token, rotated_at, revoked_at) on public.calendar_feeds to authenticated;
create policy calendar_feeds_select_own on public.calendar_feeds
  for select to authenticated using (user_id = (select auth.uid()));
create policy calendar_feeds_insert_own on public.calendar_feeds
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy calendar_feeds_update_own on public.calendar_feeds
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function public.resolve_calendar_feed(p_token text)
returns table (feed_id uuid, filters jsonb, feed_name text)
language sql stable security definer set search_path = '' as $$
  select id, filters, name from public.calendar_feeds
  where length(p_token) = 64 and token = p_token and revoked_at is null;
$$;
revoke all on function public.resolve_calendar_feed(text) from public, anon, authenticated;
grant execute on function public.resolve_calendar_feed(text) to anon;

create table public.calendar_feed_activity (
  feed_type text not null check (feed_type in ('filtered', 'schedule')),
  feed_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  first_success_at timestamptz,
  last_success_at timestamptz,
  success_count bigint not null default 0,
  failure_count bigint not null default 0,
  last_outcome text,
  last_event_count integer,
  last_duration_ms integer,
  primary key (feed_type, feed_id)
);

create table public.calendar_feed_daily_activity (
  feed_type text not null check (feed_type in ('filtered', 'schedule')),
  feed_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_date date not null,
  success_count integer not null default 0,
  failure_count integer not null default 0,
  primary key (feed_type, feed_id, activity_date)
);

create table public.calendar_feed_provider_initiations (
  id uuid primary key default gen_random_uuid(),
  feed_type text not null check (feed_type in ('filtered', 'schedule')),
  feed_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('google', 'apple', 'outlook')),
  initiated_at timestamptz not null default now()
);
create index calendar_feed_provider_initiations_feed_idx
  on public.calendar_feed_provider_initiations (feed_type, feed_id, initiated_at desc);

alter table public.calendar_feed_activity enable row level security;
alter table public.calendar_feed_daily_activity enable row level security;
alter table public.calendar_feed_provider_initiations enable row level security;
revoke all on public.calendar_feed_activity, public.calendar_feed_daily_activity,
  public.calendar_feed_provider_initiations from public, anon, authenticated;
grant select on public.calendar_feed_activity, public.calendar_feed_daily_activity,
  public.calendar_feed_provider_initiations to authenticated;
grant insert on public.calendar_feed_provider_initiations to authenticated;
create policy calendar_feed_activity_select_own on public.calendar_feed_activity
  for select to authenticated using (user_id = (select auth.uid()));
create policy calendar_feed_daily_select_own on public.calendar_feed_daily_activity
  for select to authenticated using (user_id = (select auth.uid()));
create policy calendar_feed_initiations_select_own on public.calendar_feed_provider_initiations
  for select to authenticated using (user_id = (select auth.uid()));
create policy calendar_feed_initiations_insert_own on public.calendar_feed_provider_initiations
  for insert to authenticated with check (
    user_id = (select auth.uid()) and (
      (feed_type = 'filtered' and exists (
        select 1 from public.calendar_feeds
        where id = feed_id and user_id = (select auth.uid()) and revoked_at is null
      )) or (feed_type = 'schedule' and exists (
        select 1 from public.user_calendar_subscriptions
        where id = feed_id and user_id = (select auth.uid()) and revoked_at is null
      ))
    )
  );

-- Only the server's service role may report a completed ICS response.
create function public.record_calendar_feed_delivery(
  p_feed_type text, p_feed_id uuid, p_success boolean,
  p_outcome text, p_event_count integer, p_duration_ms integer
) returns void language plpgsql security invoker set search_path = '' as $$
declare v_user_id uuid;
begin
  if p_feed_type = 'filtered' then
    select user_id into v_user_id from public.calendar_feeds where id = p_feed_id;
  elsif p_feed_type = 'schedule' then
    select user_id into v_user_id from public.user_calendar_subscriptions where id = p_feed_id;
  else
    raise exception 'Unknown feed type';
  end if;
  if v_user_id is null then raise exception 'Unknown feed'; end if;

  insert into public.calendar_feed_activity
    (feed_type, feed_id, user_id, first_success_at, last_success_at,
     success_count, failure_count, last_outcome, last_event_count, last_duration_ms)
  values
    (p_feed_type, p_feed_id, v_user_id,
     case when p_success then now() end, case when p_success then now() end,
     case when p_success then 1 else 0 end, case when p_success then 0 else 1 end,
     left(p_outcome, 40), p_event_count, p_duration_ms)
  on conflict (feed_type, feed_id) do update set
    first_success_at = coalesce(public.calendar_feed_activity.first_success_at, excluded.first_success_at),
    last_success_at = coalesce(excluded.last_success_at, public.calendar_feed_activity.last_success_at),
    success_count = public.calendar_feed_activity.success_count + excluded.success_count,
    failure_count = public.calendar_feed_activity.failure_count + excluded.failure_count,
    last_outcome = excluded.last_outcome,
    last_event_count = excluded.last_event_count,
    last_duration_ms = excluded.last_duration_ms;

  insert into public.calendar_feed_daily_activity
    (feed_type, feed_id, user_id, activity_date, success_count, failure_count)
  values (p_feed_type, p_feed_id, v_user_id, current_date,
    case when p_success then 1 else 0 end, case when p_success then 0 else 1 end)
  on conflict (feed_type, feed_id, activity_date) do update set
    success_count = public.calendar_feed_daily_activity.success_count + excluded.success_count,
    failure_count = public.calendar_feed_daily_activity.failure_count + excluded.failure_count;
end;
$$;
revoke all on function public.record_calendar_feed_delivery(text, uuid, boolean, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_calendar_feed_delivery(text, uuid, boolean, text, integer, integer)
  to service_role;
