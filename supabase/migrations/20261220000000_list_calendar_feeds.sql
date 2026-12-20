-- Owned List feeds share the feed registry and telemetry, but resolve current
-- List membership rather than a snapshot of filters or event IDs.
alter table public.calendar_feeds
  add column list_id uuid references public.lists (id) on delete restrict,
  add column source_list_id uuid;
alter table public.calendar_feeds drop constraint calendar_feeds_feed_type_check;
alter table public.calendar_feeds add constraint calendar_feeds_feed_type_check
  check (feed_type in ('filtered', 'list'));
alter table public.calendar_feeds add constraint calendar_feeds_list_association_check
  check (
    (feed_type = 'filtered' and list_id is null and source_list_id is null) or
    (feed_type = 'list' and saved_view_id is null and source_list_id is not null and
      (list_id = source_list_id or (list_id is null and revoked_at is not null)))
  );
create index calendar_feeds_list_idx on public.calendar_feeds (list_id)
  where list_id is not null;

create function public.calendar_feed_list_owner()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.source_list_id is distinct from old.source_list_id then
    raise exception 'List feed origin cannot change';
  end if;
  if new.list_id is not null and not exists (
    select 1 from public.lists where id = new.list_id and user_id = new.user_id
  ) then
    raise exception 'List must belong to feed owner';
  end if;
  return new;
end;
$$;
create trigger calendar_feed_list_owner_check
before insert or update of list_id, source_list_id, user_id on public.calendar_feeds
for each row execute function public.calendar_feed_list_owner();

-- A List token must never be interpreted as a public Filtered View feed.
create or replace function public.resolve_calendar_feed(p_token text)
returns table (feed_id uuid, filters jsonb, feed_name text)
language sql stable security definer set search_path = '' as $$
  select id, filters, name from public.calendar_feeds
  where length(p_token) = 64 and token = p_token
    and feed_type = 'filtered' and revoked_at is null;
$$;

-- An anonymous calendar client receives only approved event IDs for a valid
-- bearer token. A null event_id preserves an empty List as a valid calendar.
create function public.list_calendar_feed_events(p_token text)
returns table (feed_id uuid, feed_name text, event_id text)
language sql stable security definer set search_path = '' as $$
  select feed.id, list.name, membership.event_id
  from public.calendar_feeds as feed
  join public.lists as list on list.id = feed.list_id and list.user_id = feed.user_id
  left join public.list_events as membership on membership.list_id = list.id
  where length(p_token) = 64 and feed.token = p_token
    and feed.feed_type = 'list' and feed.revoked_at is null
  order by membership.event_id;
$$;
revoke all on function public.list_calendar_feed_events(text) from public, anon, authenticated;
grant execute on function public.list_calendar_feed_events(text) to anon;

alter table public.calendar_feed_activity drop constraint calendar_feed_activity_feed_type_check;
alter table public.calendar_feed_activity add constraint calendar_feed_activity_feed_type_check
  check (feed_type in ('filtered', 'schedule', 'list'));
alter table public.calendar_feed_daily_activity drop constraint calendar_feed_daily_activity_feed_type_check;
alter table public.calendar_feed_daily_activity add constraint calendar_feed_daily_activity_feed_type_check
  check (feed_type in ('filtered', 'schedule', 'list'));
alter table public.calendar_feed_provider_initiations drop constraint calendar_feed_provider_initiations_feed_type_check;
alter table public.calendar_feed_provider_initiations add constraint calendar_feed_provider_initiations_feed_type_check
  check (feed_type in ('filtered', 'schedule', 'list'));

drop policy calendar_feed_initiations_insert_own on public.calendar_feed_provider_initiations;
create policy calendar_feed_initiations_insert_own on public.calendar_feed_provider_initiations
  for insert to authenticated with check (
    user_id = (select auth.uid()) and (
      (feed_type in ('filtered', 'list') and exists (
        select 1 from public.calendar_feeds
        where id = feed_id and user_id = (select auth.uid())
          and feed_type = calendar_feed_provider_initiations.feed_type and revoked_at is null
      )) or (feed_type = 'schedule' and exists (
        select 1 from public.user_calendar_subscriptions
        where id = feed_id and user_id = (select auth.uid()) and revoked_at is null
      ))
    )
  );

create or replace function public.record_calendar_feed_delivery(
  p_feed_type text, p_feed_id uuid, p_success boolean,
  p_outcome text, p_event_count integer, p_duration_ms integer
) returns void language plpgsql security invoker set search_path = '' as $$
declare v_user_id uuid;
begin
  if p_feed_type in ('filtered', 'list') then
    select user_id into v_user_id from public.calendar_feeds
      where id = p_feed_id and feed_type = p_feed_type;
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

-- Lock the List before its feeds so a concurrent association cannot appear
-- between the confirmation check and deletion. Feed/activity rows survive.
create function public.delete_list_with_calendar_feeds(
  p_list_id uuid, p_revoke_active boolean
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_active integer;
begin
  if v_user_id is null then return false; end if;
  perform 1 from public.lists where id = p_list_id and user_id = v_user_id for update;
  if not found then return false; end if;
  perform 1 from public.calendar_feeds
    where list_id = p_list_id and user_id = v_user_id for update;
  select count(*) into v_active from public.calendar_feeds
    where list_id = p_list_id and user_id = v_user_id and revoked_at is null;
  if v_active > 0 and p_revoke_active is not true then
    raise exception 'Active calendar feeds require confirmation' using errcode = 'P0001';
  end if;
  update public.calendar_feeds
    set revoked_at = coalesce(revoked_at, now()), list_id = null
    where list_id = p_list_id and user_id = v_user_id;
  delete from public.lists where id = p_list_id and user_id = v_user_id;
  return true;
end;
$$;
revoke all on function public.delete_list_with_calendar_feeds(uuid, boolean)
  from public, anon;
grant execute on function public.delete_list_with_calendar_feeds(uuid, boolean)
  to authenticated;
