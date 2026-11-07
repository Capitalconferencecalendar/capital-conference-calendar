alter table public.user_schedule
  add column target_audiences text[] not null default '{}'::text[]
  check (
    target_audiences <@ array['public_companies', 'private_companies', 'investors', 'service_providers']::text[]
    and array_position(target_audiences, null) is null
  );

grant update (target_audiences) on public.user_schedule to authenticated;
