-- A calendar URL is a bearer capability. Only its owner can read or rotate it;
-- the public lookup returns event IDs, never account identifiers or write access.
create table public.user_calendar_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null unique default (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ),
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now(),
  constraint calendar_token_format check (token ~ '^[0-9a-f]{64}$')
);

create function public.rotate_user_calendar_token()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.token := replace(pg_catalog.gen_random_uuid()::text, '-', '') ||
    replace(pg_catalog.gen_random_uuid()::text, '-', '');
  new.rotated_at := now();
  return new;
end;
$$;

create trigger user_calendar_subscription_rotate
before update on public.user_calendar_subscriptions
for each row execute function public.rotate_user_calendar_token();

alter table public.user_calendar_subscriptions enable row level security;
revoke all on public.user_calendar_subscriptions from public, anon, authenticated;
grant select on public.user_calendar_subscriptions to authenticated;
grant insert (user_id) on public.user_calendar_subscriptions to authenticated;
grant update (token) on public.user_calendar_subscriptions to authenticated;

create policy calendar_subscription_select_own on public.user_calendar_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy calendar_subscription_insert_own on public.user_calendar_subscriptions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy calendar_subscription_update_own on public.user_calendar_subscriptions
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function public.my_schedule_feed_event_ids(p_token text)
returns table (event_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select schedule.event_id
  from public.user_calendar_subscriptions as subscription
  left join public.user_schedule as schedule on schedule.user_id = subscription.user_id
  where length(p_token) = 64 and subscription.token = p_token
  order by schedule.created_at, schedule.event_id;
$$;

revoke all on function public.my_schedule_feed_event_ids(text) from public, anon, authenticated;
grant execute on function public.my_schedule_feed_event_ids(text) to anon;
revoke all on function public.rotate_user_calendar_token() from public, anon, authenticated;
