-- Append-only acceptance history. The earlier account migration has not been
-- applied to hosted Development; this follow-up preserves its reviewed shape.
create table public.account_legal_acceptances (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  terms_version text not null,
  terms_sha256 text not null check (terms_sha256 ~ '^[a-f0-9]{64}$'),
  terms_accepted_at timestamptz not null,
  privacy_version text not null,
  privacy_sha256 text not null check (privacy_sha256 ~ '^[a-f0-9]{64}$'),
  privacy_acknowledged_at timestamptz not null,
  unique (user_id, terms_version, terms_sha256, privacy_version, privacy_sha256)
);
create index account_legal_acceptances_user_time_idx
  on public.account_legal_acceptances (user_id, terms_accepted_at desc);
alter table public.account_legal_acceptances enable row level security;
revoke all on public.account_legal_acceptances from public, anon, authenticated, service_role;
revoke all on sequence public.account_legal_acceptances_id_seq from public, anon, authenticated, service_role;

create function public.block_account_legal_acceptance_mutation()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Legal acceptance history is immutable';
end;
$$;
create trigger account_legal_acceptances_immutable
before update or delete on public.account_legal_acceptances
for each row execute function public.block_account_legal_acceptance_mutation();

drop function public.complete_professional_registration(uuid, text, text, text, text, text, text, text, text);
create function public.complete_professional_registration(
  p_user_id uuid, p_email text, p_first_name text, p_last_name text,
  p_company text, p_title text, p_linkedin_url text,
  p_terms_version text, p_privacy_version text,
  p_terms_sha256 text, p_privacy_sha256 text
) returns void language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := clock_timestamp();
begin
  if (select auth.role()) <> 'service_role'
    or not exists (select 1 from auth.users u where u.id = p_user_id and lower(u.email) = lower(p_email))
    or exists (select 1 from public.account_access where user_id = p_user_id)
    or length(p_terms_version) < 1 or length(p_privacy_version) < 1
    or coalesce(p_terms_sha256, '') !~ '^[a-f0-9]{64}$'
    or coalesce(p_privacy_sha256, '') !~ '^[a-f0-9]{64}$' then
    raise exception 'Registration could not be completed';
  end if;
  insert into public.profiles
    (user_id, first_name, last_name, display_name, company, title, linkedin_url)
  values (p_user_id, p_first_name, p_last_name, p_first_name || ' ' || p_last_name,
    p_company, p_title, p_linkedin_url)
  on conflict (user_id) do nothing;
  insert into public.account_access
    (user_id, status, terms_version, terms_accepted_at, privacy_version, privacy_acknowledged_at)
  values (p_user_id, 'active', p_terms_version, v_now, p_privacy_version, v_now);
  insert into public.account_legal_acceptances
    (user_id, terms_version, terms_sha256, terms_accepted_at,
      privacy_version, privacy_sha256, privacy_acknowledged_at)
  values (p_user_id, p_terms_version, p_terms_sha256, v_now,
    p_privacy_version, p_privacy_sha256, v_now);
end;
$$;
revoke all on function public.complete_professional_registration(
  uuid, text, text, text, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_professional_registration(
  uuid, text, text, text, text, text, text, text, text, text, text
) to service_role;

drop function public.accept_account_documents(uuid, text, text);
create function public.accept_account_documents(
  p_user_id uuid, p_terms_version text, p_privacy_version text,
  p_terms_sha256 text, p_privacy_sha256 text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := clock_timestamp();
begin
  if (select auth.role()) <> 'service_role'
    or length(p_terms_version) < 1 or length(p_privacy_version) < 1
    or coalesce(p_terms_sha256, '') !~ '^[a-f0-9]{64}$'
    or coalesce(p_privacy_sha256, '') !~ '^[a-f0-9]{64}$' then
    return false;
  end if;
  update public.account_access set
    legacy_access = false,
    terms_version = p_terms_version,
    terms_accepted_at = v_now,
    privacy_version = p_privacy_version,
    privacy_acknowledged_at = v_now
  where user_id = p_user_id and status = 'active';
  if not found then return false; end if;
  insert into public.account_legal_acceptances
    (user_id, terms_version, terms_sha256, terms_accepted_at,
      privacy_version, privacy_sha256, privacy_acknowledged_at)
  values (p_user_id, p_terms_version, p_terms_sha256, v_now,
    p_privacy_version, p_privacy_sha256, v_now)
  on conflict (user_id, terms_version, terms_sha256, privacy_version, privacy_sha256) do nothing;
  return true;
end;
$$;
revoke all on function public.accept_account_documents(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.accept_account_documents(uuid, text, text, text, text)
  to service_role;
