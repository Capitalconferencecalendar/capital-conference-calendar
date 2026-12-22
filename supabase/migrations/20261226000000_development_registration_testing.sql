-- Development project only. Draft acknowledgments never populate binding legal acceptance fields.
create table public.development_test_acknowledgments (
  user_id uuid primary key references auth.users (id) on delete cascade,
  terms_version text not null check (terms_version = 'draft-1.0-development-test'),
  terms_sha256 text not null check (terms_sha256 ~ '^[a-f0-9]{64}$'),
  privacy_version text not null check (privacy_version = 'draft-1.0-development-test'),
  privacy_sha256 text not null check (privacy_sha256 ~ '^[a-f0-9]{64}$'),
  acknowledged_at timestamptz not null default now()
);
alter table public.development_test_acknowledgments enable row level security;
revoke all on public.development_test_acknowledgments from public, anon, authenticated, service_role;

create function public.block_development_test_acknowledgment_mutation()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Development test acknowledgments are immutable';
end;
$$;
create trigger development_test_acknowledgments_immutable
before update or delete on public.development_test_acknowledgments
for each row execute function public.block_development_test_acknowledgment_mutation();

create or replace function ccc_private.account_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.account_access a
    join auth.users u on u.id = a.user_id
    where a.user_id = p_user_id and a.status = 'active'
      and (a.legacy_access or (
        a.terms_version is not null and a.terms_accepted_at is not null
        and a.privacy_version is not null and a.privacy_acknowledged_at is not null
      ) or exists (
        select 1 from public.development_test_acknowledgments d
        where d.user_id = a.user_id
      ))
      and u.email_confirmed_at is not null
  );
$$;

create function public.complete_development_test_registration(
  p_user_id uuid, p_email text, p_first_name text, p_last_name text,
  p_company text, p_title text, p_linkedin_url text,
  p_terms_sha256 text, p_privacy_sha256 text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.role()) <> 'service_role'
    or not exists (select 1 from auth.users u where u.id = p_user_id and lower(u.email) = lower(p_email))
    or exists (select 1 from public.account_access where user_id = p_user_id)
    or length(btrim(p_first_name)) < 1 or length(btrim(p_last_name)) < 1
    or length(btrim(p_company)) < 1 or length(btrim(p_title)) < 1
    or coalesce(p_terms_sha256, '') !~ '^[a-f0-9]{64}$'
    or coalesce(p_privacy_sha256, '') !~ '^[a-f0-9]{64}$' then
    raise exception 'Development registration could not be completed' using errcode = '42501';
  end if;
  insert into public.profiles
    (user_id, first_name, last_name, display_name, company, title, linkedin_url)
  values (p_user_id, p_first_name, p_last_name, p_first_name || ' ' || p_last_name,
    p_company, p_title, p_linkedin_url)
  on conflict (user_id) do nothing;
  insert into public.account_access (user_id, status, legacy_access)
    values (p_user_id, 'active', false);
  insert into public.development_test_acknowledgments
    (user_id, terms_version, terms_sha256, privacy_version, privacy_sha256)
  values (p_user_id, 'draft-1.0-development-test', p_terms_sha256,
    'draft-1.0-development-test', p_privacy_sha256);
end;
$$;
revoke all on function public.complete_development_test_registration(
  uuid, text, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_development_test_registration(
  uuid, text, text, text, text, text, text, text, text
) to service_role;
