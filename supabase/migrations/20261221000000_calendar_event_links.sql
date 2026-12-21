-- Opaque, account-owned links embedded only in subscribed calendar feeds.
-- Revocation preserves attribution history but makes existing links unusable.
create table public.calendar_event_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  feed_type text not null check (feed_type in ('schedule', 'list', 'filtered')),
  feed_id uuid not null,
  source_list_id uuid,
  saved_view_id uuid,
  event_id text not null check (length(event_id) between 1 and 80),
  destination_type text not null check (destination_type in ('ccc', 'official')),
  created_at timestamptz not null default now(),
  unique (feed_type, feed_id, event_id, destination_type)
);
create index calendar_event_links_feed_idx on public.calendar_event_links (feed_type, feed_id);

create table public.calendar_link_requests (
  id bigint generated always as identity primary key,
  link_id uuid not null references public.calendar_event_links (id) on delete cascade,
  requested_at timestamptz not null default now(),
  classification text not null check (classification in ('likely_human', 'automated_or_unknown'))
);
create index calendar_link_requests_age_idx on public.calendar_link_requests (requested_at);

create table public.calendar_link_daily_activity (
  link_id uuid not null references public.calendar_event_links (id) on delete cascade,
  activity_date date not null,
  raw_requests bigint not null default 0,
  likely_human_requests bigint not null default 0,
  primary key (link_id, activity_date)
);
create index calendar_link_daily_age_idx on public.calendar_link_daily_activity (activity_date);

alter table public.calendar_event_links enable row level security;
alter table public.calendar_link_requests enable row level security;
alter table public.calendar_link_daily_activity enable row level security;
revoke all on public.calendar_event_links, public.calendar_link_requests,
  public.calendar_link_daily_activity from public, anon, authenticated;

-- Only the server-side secret-key role may allocate and resolve links. The
-- database derives ownership and source IDs from the existing feed registry.
create function public.ensure_calendar_event_links(
  p_feed_type text, p_feed_id uuid, p_event_ids text[], p_official_ids text[]
) returns table (link_id uuid, event_id text, destination_type text)
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_list_id uuid;
  v_saved_view_id uuid;
begin
  if cardinality(p_event_ids) > 3000 or cardinality(p_official_ids) > 3000 then
    raise exception 'Too many events';
  end if;
  if p_feed_type = 'schedule' then
    select s.user_id into v_user_id from public.user_calendar_subscriptions s
      where s.id = p_feed_id and s.revoked_at is null;
  elsif p_feed_type in ('list', 'filtered') then
    select f.user_id, f.source_list_id, f.saved_view_id
      into v_user_id, v_list_id, v_saved_view_id
      from public.calendar_feeds f
      where f.id = p_feed_id and f.feed_type = p_feed_type and f.revoked_at is null;
  end if;
  if v_user_id is null then raise exception 'Unknown active feed'; end if;

  insert into public.calendar_event_links
    (user_id, feed_type, feed_id, source_list_id, saved_view_id, event_id, destination_type)
  select v_user_id, p_feed_type, p_feed_id, v_list_id, v_saved_view_id, selected.event_id, selected.destination_type
  from (
    select distinct e as event_id, 'ccc'::text as destination_type from unnest(p_event_ids) e
    union all
    select distinct e as event_id, 'official'::text as destination_type from unnest(p_official_ids) e
      where e = any(p_event_ids)
  ) selected
  where length(selected.event_id) between 1 and 80
  on conflict do nothing;

  return query select l.id, l.event_id, l.destination_type
    from public.calendar_event_links l
    where l.feed_type = p_feed_type and l.feed_id = p_feed_id
      and ((l.destination_type = 'ccc' and l.event_id = any(p_event_ids))
        or (l.destination_type = 'official' and l.event_id = any(p_official_ids)));
end;
$$;

create function public.resolve_calendar_event_link(p_link_id uuid)
returns table (link_id uuid, event_id text, destination_type text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.event_id, l.destination_type
  from public.calendar_event_links l
  where l.id = p_link_id and (
    (l.feed_type = 'schedule' and exists (
      select 1 from public.user_calendar_subscriptions s
      where s.id = l.feed_id and s.user_id = l.user_id and s.revoked_at is null
    )) or
    (l.feed_type in ('list', 'filtered') and exists (
      select 1 from public.calendar_feeds f
      where f.id = l.feed_id and f.user_id = l.user_id
        and f.feed_type = l.feed_type and f.revoked_at is null
    ))
  );
$$;

create function public.record_calendar_link_request(p_link_id uuid, p_classification text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_classification not in ('likely_human', 'automated_or_unknown') then
    raise exception 'Invalid classification';
  end if;
  insert into public.calendar_link_requests (link_id, classification)
    values (p_link_id, p_classification);
  insert into public.calendar_link_daily_activity
    (link_id, activity_date, raw_requests, likely_human_requests)
    values (p_link_id, current_date, 1, case when p_classification = 'likely_human' then 1 else 0 end)
  on conflict (link_id, activity_date) do update set
    raw_requests = public.calendar_link_daily_activity.raw_requests + 1,
    likely_human_requests = public.calendar_link_daily_activity.likely_human_requests
      + excluded.likely_human_requests;
end;
$$;

revoke all on function public.ensure_calendar_event_links(text, uuid, text[], text[]),
  public.resolve_calendar_event_link(uuid),
  public.record_calendar_link_request(uuid, text)
  from public, anon, authenticated;
grant execute on function public.ensure_calendar_event_links(text, uuid, text[], text[]),
  public.resolve_calendar_event_link(uuid),
  public.record_calendar_link_request(uuid, text) to service_role;

create function public.prune_calendar_link_activity()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.calendar_link_requests
    where requested_at < now() - interval '90 days';
  delete from public.calendar_link_daily_activity
    where activity_date < (now() - interval '12 months')::date;
end;
$$;
revoke all on function public.prune_calendar_link_activity() from public, anon, authenticated;

-- Supabase Cron runs retention independently of incoming application traffic.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('ccc-calendar-link-retention', '15 3 * * *',
  'select public.prune_calendar_link_activity()');
