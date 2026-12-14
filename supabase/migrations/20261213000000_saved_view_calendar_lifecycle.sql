-- Preserve feed history while removing a Saved Filter Set. Locking the set
-- prevents a concurrent feed association from appearing after confirmation.
create function public.delete_saved_view_with_calendar_feeds(
  p_view_id uuid, p_revoke_active boolean
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_active integer;
begin
  if v_user_id is null then return false; end if;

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

revoke all on function public.delete_saved_view_with_calendar_feeds(uuid, boolean)
  from public, anon;
grant execute on function public.delete_saved_view_with_calendar_feeds(uuid, boolean)
  to authenticated;
