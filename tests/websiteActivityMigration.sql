-- Execute after the website activity migration inside one transaction, then roll back.
do $$
declare
  v_user uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_dedupe text := repeat('a', 64);
begin
  insert into auth.users (id) values (v_user), (v_other);
  insert into public.profiles (user_id) values (v_user), (v_other);

  if has_table_privilege('anon', 'public.website_activity', 'SELECT')
    or has_table_privilege('authenticated', 'public.website_activity', 'INSERT')
    or has_column_privilege('authenticated', 'public.profiles', 'last_activity_at', 'UPDATE')
    or has_column_privilege('authenticated', 'public.profiles', 'last_sign_in_at', 'INSERT')
    or has_function_privilege('authenticated',
      'public.record_website_activity(uuid,text,text,uuid,uuid,text,text)', 'EXECUTE') then
    raise exception 'Website analytics exposed to client roles';
  end if;

  if not public.record_website_activity(v_user, 'sign_in')
    or not public.record_website_activity(v_user, 'visit_discovery', p_dedupe_key := v_dedupe)
    or public.record_website_activity(v_user, 'visit_discovery', p_dedupe_key := v_dedupe)
    or not public.record_website_activity(v_user, 'schedule_add', 'rec12345678901234')
    or not public.record_website_activity(v_other, 'visit_workspace') then
    raise exception 'Activity insert or deduplication failed';
  end if;
  if (select count(*) from public.website_activity where user_id = v_user) <> 3
    or (select count(*) from public.website_activity where user_id = v_other) <> 1
    or (select request_count from public.website_activity_daily
      where user_id = v_user and action = 'visit_discovery') <> 1
    or (select last_sign_in_at from public.profiles where user_id = v_user) is null
    or (select last_activity_at from public.profiles where user_id = v_other) is null then
    raise exception 'Ownership, daily count, or profile timestamps incorrect';
  end if;

  begin
    perform public.record_website_activity(v_user, 'not_allowed');
    raise exception 'Invalid action was accepted';
  exception when check_violation then null;
  end;

  update public.website_activity set occurred_at = now() - interval '91 days';
  update public.website_activity_daily set activity_date = (now() - interval '13 months')::date;
  perform public.prune_website_activity();
  if exists (select 1 from public.website_activity)
    or exists (select 1 from public.website_activity_daily) then
    raise exception 'Retention pruning failed';
  end if;
end;
$$;
