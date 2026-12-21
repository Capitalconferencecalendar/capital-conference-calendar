-- New accounts require verified email and recorded legal acceptance. Existing
-- accounts and workspace rows remain intact, pending acceptance on Account.
create table public.account_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'suspended')),
  legacy_access boolean not null default false,
  terms_version text,
  terms_accepted_at timestamptz,
  privacy_version text,
  privacy_acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  constraint account_access_terms_pair check ((terms_version is null) = (terms_accepted_at is null)),
  constraint account_access_privacy_pair check ((privacy_version is null) = (privacy_acknowledged_at is null))
);
insert into public.account_access (user_id, legacy_access)
select id, true from auth.users on conflict do nothing;
alter table public.account_access enable row level security;
revoke all on public.account_access from public, anon, authenticated;

create function public.account_access_status_timestamp()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status is distinct from old.status then new.status_changed_at = now(); end if;
  return new;
end;
$$;
create trigger account_access_status_changed
before update of status on public.account_access
for each row execute function public.account_access_status_timestamp();

alter table public.profiles
  add column first_name text,
  add column last_name text,
  add column linkedin_url text;
revoke update (display_name, company, title) on public.profiles from authenticated;
grant insert (user_id, display_name, company, title, first_name, last_name, linkedin_url),
  update (display_name, company, title, first_name, last_name, linkedin_url)
  on public.profiles to authenticated;

create schema if not exists ccc_private;
revoke all on schema ccc_private from public, anon, authenticated;
create function ccc_private.account_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.account_access a
    join auth.users u on u.id = a.user_id
    where a.user_id = p_user_id and a.status = 'active'
      and (a.legacy_access or (
        a.terms_version is not null and a.terms_accepted_at is not null
        and a.privacy_version is not null and a.privacy_acknowledged_at is not null
      ))
      and u.email_confirmed_at is not null
  );
$$;
revoke all on function ccc_private.account_active(uuid) from public, anon, authenticated;

create function public.account_is_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select ((select auth.role()) = 'service_role' or p_user_id = (select auth.uid()))
    and ccc_private.account_active(p_user_id);
$$;
revoke all on function public.account_is_active(uuid) from public, anon, authenticated;
grant execute on function public.account_is_active(uuid) to authenticated, service_role;

create function public.complete_professional_registration(
  p_user_id uuid, p_email text, p_first_name text, p_last_name text,
  p_company text, p_title text, p_linkedin_url text,
  p_terms_version text, p_privacy_version text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.role()) <> 'service_role'
    or not exists (select 1 from auth.users u where u.id = p_user_id and lower(u.email) = lower(p_email))
    or exists (select 1 from public.account_access where user_id = p_user_id)
    or length(p_terms_version) < 1 or length(p_privacy_version) < 1 then
    raise exception 'Registration could not be completed';
  end if;
  insert into public.profiles
    (user_id, first_name, last_name, display_name, company, title, linkedin_url)
  values (p_user_id, p_first_name, p_last_name, p_first_name || ' ' || p_last_name,
    p_company, p_title, p_linkedin_url)
  on conflict (user_id) do nothing;
  insert into public.account_access
    (user_id, status, terms_version, terms_accepted_at, privacy_version, privacy_acknowledged_at)
  values (p_user_id, 'active', p_terms_version, now(), p_privacy_version, now());
end;
$$;
revoke all on function public.complete_professional_registration(
  uuid, text, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_professional_registration(
  uuid, text, text, text, text, text, text, text, text
) to service_role;

create function public.accept_account_documents(
  p_user_id uuid, p_terms_version text, p_privacy_version text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.role()) <> 'service_role'
    or length(p_terms_version) < 1 or length(p_privacy_version) < 1 then
    return false;
  end if;
  update public.account_access set
    legacy_access = false,
    terms_version = p_terms_version,
    terms_accepted_at = now(),
    privacy_version = p_privacy_version,
    privacy_acknowledged_at = now()
  where user_id = p_user_id and status = 'active';
  return found;
end;
$$;
revoke all on function public.accept_account_documents(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.accept_account_documents(uuid, text, text)
  to service_role;

-- Apply the same live account check to each existing owner policy. This keeps
-- ownership predicates intact and blocks suspended users even with old JWTs.
do $$
declare p record;
declare predicate text := 'public.account_is_active((select auth.uid()))';
begin
  for p in select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public' and tablename = any(array[
      'user_schedule', 'lists', 'list_events', 'saved_views',
      'user_calendar_subscriptions', 'calendar_feeds',
      'calendar_feed_activity', 'calendar_feed_daily_activity',
      'calendar_feed_provider_initiations'
    ])
  loop
    if p.qual is not null then
      execute format('alter policy %I on public.%I using ((%s) and %s)',
        p.policyname, p.tablename, p.qual, predicate);
    end if;
    if p.with_check is not null then
      execute format('alter policy %I on public.%I with check ((%s) and %s)',
        p.policyname, p.tablename, p.with_check, predicate);
    end if;
  end loop;
end;
$$;

alter policy profiles_select_own on public.profiles
  using (user_id = (select auth.uid()) and public.account_is_active((select auth.uid())));
alter policy profiles_insert_own on public.profiles
  with check (user_id = (select auth.uid()) and public.account_is_active((select auth.uid())));
alter policy profiles_update_own on public.profiles
  using (user_id = (select auth.uid()) and public.account_is_active((select auth.uid())))
  with check (user_id = (select auth.uid()) and public.account_is_active((select auth.uid())));
alter policy profiles_delete_own on public.profiles
  using (user_id = (select auth.uid()) and public.account_is_active((select auth.uid())));

-- Token-authorized calendar reads have no session; enforce the same current
-- account status inside their security-definer resolvers.
create or replace function public.my_schedule_feed_event_ids(p_token text)
returns table (event_id text, feed_id uuid)
language sql stable security definer set search_path = '' as $$
  select schedule.event_id, subscription.id
  from public.user_calendar_subscriptions as subscription
  left join public.user_schedule as schedule on schedule.user_id = subscription.user_id
  where length(p_token) = 64 and subscription.token = p_token
    and subscription.revoked_at is null
    and ccc_private.account_active(subscription.user_id)
  order by schedule.created_at, schedule.event_id;
$$;
create or replace function public.resolve_calendar_feed(p_token text)
returns table (feed_id uuid, filters jsonb, feed_name text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.filters, f.name from public.calendar_feeds f
  where length(p_token) = 64 and f.token = p_token
    and f.feed_type = 'filtered' and f.revoked_at is null
    and ccc_private.account_active(f.user_id);
$$;
create or replace function public.list_calendar_feed_events(p_token text)
returns table (feed_id uuid, feed_name text, event_id text)
language sql stable security definer set search_path = '' as $$
  select feed.id, list.name, membership.event_id
  from public.calendar_feeds as feed
  join public.lists as list on list.id = feed.list_id and list.user_id = feed.user_id
  left join public.list_events as membership on membership.list_id = list.id
  where length(p_token) = 64 and feed.token = p_token
    and feed.feed_type = 'list' and feed.revoked_at is null
    and ccc_private.account_active(feed.user_id)
  order by membership.event_id;
$$;
create or replace function public.resolve_calendar_event_link(p_link_id uuid)
returns table (link_id uuid, event_id text, destination_type text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.event_id, l.destination_type
  from public.calendar_event_links l
  where l.id = p_link_id and ccc_private.account_active(l.user_id) and (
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

-- These owner-scoped deletion RPCs run as definers and therefore need an
-- explicit current-status check in addition to the table policies above.
create or replace function public.delete_saved_view_with_calendar_feeds(
  p_view_id uuid, p_revoke_active boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_active integer;
begin
  if v_user_id is null or not ccc_private.account_active(v_user_id) then return false; end if;
  perform 1 from public.saved_views
    where id = p_view_id and user_id = v_user_id for update;
  if not found then return false; end if;
  perform 1 from public.calendar_feeds
    where saved_view_id = p_view_id and user_id = v_user_id for update;
  select count(*) into v_active from public.calendar_feeds
    where saved_view_id = p_view_id and user_id = v_user_id and revoked_at is null;
  if v_active > 0 and p_revoke_active is not true then
    raise exception 'Active calendar feeds require confirmation' using errcode = 'P0001';
  end if;
  update public.calendar_feeds
    set revoked_at = coalesce(revoked_at, now()), saved_view_id = null
    where saved_view_id = p_view_id and user_id = v_user_id;
  delete from public.saved_views where id = p_view_id and user_id = v_user_id;
  return true;
end;
$$;
create or replace function public.delete_list_with_calendar_feeds(
  p_list_id uuid, p_revoke_active boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_active integer;
begin
  if v_user_id is null or not ccc_private.account_active(v_user_id) then return false; end if;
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
