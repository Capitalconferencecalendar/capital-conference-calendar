-- Run after the migration in one transaction, then ROLLBACK the whole fixture.
do $$
declare
  v_user uuid;
  v_feed uuid;
  v_list uuid;
  v_saved_view uuid;
  v_other_user uuid;
  v_other_feed uuid;
  v_other_link uuid;
  v_list_feed uuid;
  v_list_link uuid;
  v_filtered_feed uuid;
  v_filtered_link uuid;
  v_link uuid;
  v_repeat uuid;
  v_type text;
begin
  select id into v_user from auth.users limit 1;
  if v_user is null then raise exception 'Local test user required'; end if;
  insert into auth.users (id) values (gen_random_uuid()) returning id into v_other_user;
  insert into public.lists (user_id, name) values (v_user, 'Tracking fixture') returning id into v_list;
  insert into public.saved_views (user_id, name, filters, filter_mode)
    values (v_user, 'Tracking fixture', '{}', 'and') returning id into v_saved_view;

  if has_function_privilege('anon', 'public.ensure_calendar_event_links(text, uuid, text[], text[])', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.resolve_calendar_event_link(uuid)', 'EXECUTE')
    or has_function_privilege('anon', 'public.record_calendar_link_request(uuid, text)', 'EXECUTE')
    or has_table_privilege('anon', 'public.calendar_event_links', 'SELECT')
    or has_table_privilege('authenticated', 'public.calendar_link_requests', 'INSERT') then
    raise exception 'Tracking RPC exposed to client roles';
  end if;

  foreach v_type in array array['schedule', 'list', 'filtered'] loop
    if v_type = 'schedule' then
      insert into public.user_calendar_subscriptions (user_id) values (v_user) returning id into v_feed;
    elsif v_type = 'list' then
      insert into public.calendar_feeds
        (user_id, feed_type, list_id, source_list_id, config_key, filters)
        values (v_user, 'list', v_list, v_list, repeat('a', 64), '{}') returning id into v_feed;
    else
      insert into public.calendar_feeds
        (user_id, feed_type, saved_view_id, config_key, filters)
        values (v_user, 'filtered', v_saved_view, repeat('b', 64), '{}') returning id into v_feed;
    end if;

    select link_id into v_link from public.ensure_calendar_event_links(
      v_type, v_feed, array['recApprovedFixture'], array['recApprovedFixture'])
      where destination_type = 'ccc';
    select link_id into v_repeat from public.ensure_calendar_event_links(
      v_type, v_feed, array['recApprovedFixture'], array['recApprovedFixture'])
      where destination_type = 'ccc';
    if v_link is null or v_link <> v_repeat then raise exception 'Link ID not stable for %', v_type; end if;
    if (select count(*) from public.calendar_event_links where feed_id = v_feed) <> 2 then
      raise exception 'Duplicate registry rows for %', v_type;
    end if;
    if (select user_id from public.calendar_event_links where id = v_link) <> v_user then
      raise exception 'Incorrect owner attribution for %', v_type;
    end if;
    if v_type = 'list' and (select source_list_id from public.calendar_event_links where id = v_link) <> v_list then
      raise exception 'Incorrect List attribution';
    end if;
    if v_type = 'filtered' and (select saved_view_id from public.calendar_event_links where id = v_link) <> v_saved_view then
      raise exception 'Incorrect Filter Set attribution';
    end if;
    if v_type = 'list' then v_list_feed := v_feed; v_list_link := v_link; end if;
    if v_type = 'filtered' then v_filtered_feed := v_feed; v_filtered_link := v_link; end if;
    if not exists (select 1 from public.resolve_calendar_event_link(v_link)) then
      raise exception 'Active link did not resolve for %', v_type;
    end if;
    perform public.record_calendar_link_request(v_link, 'likely_human');
    perform public.record_calendar_link_request(v_link, 'automated_or_unknown');
    if (select count(*) from public.calendar_link_requests where link_id = v_link) <> 2
      or (select raw_requests from public.calendar_link_daily_activity where link_id = v_link) <> 2
      or (select likely_human_requests from public.calendar_link_daily_activity where link_id = v_link) <> 1 then
      raise exception 'Telemetry totals incorrect for %', v_type;
    end if;

    if v_type = 'schedule' then
      update public.user_calendar_subscriptions set revoked_at = now() where id = v_feed;
    else
      update public.calendar_feeds set revoked_at = now() where id = v_feed;
    end if;
    if exists (select 1 from public.resolve_calendar_event_link(v_link)) then
      raise exception 'Revoked link still resolves for %', v_type;
    end if;
  end loop;

  insert into public.user_calendar_subscriptions (user_id) values (v_other_user)
    returning id into v_other_feed;
  select link_id into v_other_link from public.ensure_calendar_event_links(
    'schedule', v_other_feed, array['recApprovedFixture'], array[]::text[]);
  if v_other_link is null or v_other_link = v_link
    or (select user_id from public.calendar_event_links where id = v_other_link) <> v_other_user then
    raise exception 'Cross-account link attribution failed';
  end if;

  update public.calendar_feeds set list_id = null where id = v_list_feed;
  delete from public.lists where id = v_list;
  update public.calendar_feeds set saved_view_id = null where id = v_filtered_feed;
  delete from public.saved_views where id = v_saved_view;
  if (select source_list_id from public.calendar_event_links where id = v_list_link) <> v_list
    or (select saved_view_id from public.calendar_event_links where id = v_filtered_link) <> v_saved_view
    or exists (select 1 from public.resolve_calendar_event_link(v_list_link))
    or exists (select 1 from public.resolve_calendar_event_link(v_filtered_link)) then
    raise exception 'Deleted source did not preserve history and reject old links';
  end if;

  update public.calendar_link_requests set requested_at = now() - interval '91 days';
  update public.calendar_link_daily_activity set activity_date = (now() - interval '13 months')::date;
  perform public.prune_calendar_link_activity();
  if exists (select 1 from public.calendar_link_requests)
    or exists (select 1 from public.calendar_link_daily_activity) then
    raise exception 'Retention pruning failed';
  end if;
end;
$$;
