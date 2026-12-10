create table private.password_recovery_sets (
  owner_email text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  code_hashes text[] not null,
  failed_attempts integer not null default 0,
  attempts_until timestamptz,
  reservation_id uuid,
  reserved_until timestamptz,
  change_started boolean not null default false,
  check (cardinality(code_hashes) in (0, 5)),
  check ((reservation_id is null) = (reserved_until is null))
);

alter table private.password_recovery_sets enable row level security;
revoke all on private.password_recovery_sets from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update on private.password_recovery_sets to service_role;
grant select (user_id, role, is_active) on public.app_users to service_role;

create function public.count_password_recovery_codes(p_email text, p_owner_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select cardinality(code_hashes)
    from private.password_recovery_sets
    where owner_email = p_email and owner_id = p_owner_id and not change_started
  ), 0);
$$;

create function public.replace_password_recovery_codes(p_email text, p_owner_id uuid, p_hashes text[])
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if cardinality(p_hashes) is distinct from 5
    or (select count(distinct hash) from unnest(p_hashes) hash where hash ~ '^[0-9a-f]{64}$') <> 5
    or not exists (
      select 1 from public.app_users where user_id = p_owner_id and role = 'owner' and is_active
    )
  then
    return false;
  end if;

  insert into private.password_recovery_sets as sets (owner_email, owner_id, code_hashes)
  values (p_email, p_owner_id, p_hashes)
  on conflict (owner_email) do update
  set owner_id = excluded.owner_id, code_hashes = excluded.code_hashes,
      failed_attempts = 0, attempts_until = null, reservation_id = null, reserved_until = null, change_started = false
  where sets.reserved_until is null or sets.reserved_until <= clock_timestamp();
  return found;
end;
$$;

create function public.reserve_password_recovery_code(p_email text, p_hash text, p_reservation uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  codes private.password_recovery_sets%rowtype;
  checked_at timestamptz;
begin
  select * into codes from private.password_recovery_sets where owner_email = p_email for update;
  if not found or codes.change_started or cardinality(codes.code_hashes) = 0 then return null; end if;
  checked_at := clock_timestamp();

  if codes.reserved_until > checked_at or
    (codes.attempts_until > checked_at and codes.failed_attempts >= 8) or
    not exists (
      select 1 from public.app_users where user_id = codes.owner_id and role = 'owner' and is_active
    )
  then
    return null;
  end if;

  if p_hash is null or not (p_hash = any(codes.code_hashes)) then
    update private.password_recovery_sets
    set failed_attempts = case when attempts_until > checked_at then failed_attempts + 1 else 1 end,
        attempts_until = case when attempts_until > checked_at then attempts_until else checked_at + interval '10 minutes' end
    where owner_email = p_email;
    return null;
  end if;

  update private.password_recovery_sets
  set reservation_id = p_reservation, reserved_until = checked_at + interval '2 minutes',
      failed_attempts = 0, attempts_until = null
  where owner_email = p_email;
  return codes.owner_id;
end;
$$;

create function public.begin_password_recovery_change(p_email text, p_reservation uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update private.password_recovery_sets as sets
  set change_started = true
  where owner_email = p_email and reservation_id = p_reservation and not change_started
    and reserved_until > clock_timestamp()
    and exists (
      select 1 from public.app_users where user_id = sets.owner_id and role = 'owner' and is_active
    );
  return found;
end;
$$;

create function public.finish_password_recovery_code(p_email text, p_reservation uuid, p_consumed boolean)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update private.password_recovery_sets
  set code_hashes = case when p_consumed then array[]::text[] else code_hashes end,
      reservation_id = null, reserved_until = null, change_started = false
  where owner_email = p_email and reservation_id = p_reservation;
  return found;
end;
$$;

revoke all on function public.count_password_recovery_codes(text, uuid),
  public.replace_password_recovery_codes(text, uuid, text[]),
  public.reserve_password_recovery_code(text, text, uuid),
  public.begin_password_recovery_change(text, uuid),
  public.finish_password_recovery_code(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.count_password_recovery_codes(text, uuid),
  public.replace_password_recovery_codes(text, uuid, text[]),
  public.reserve_password_recovery_code(text, text, uuid),
  public.begin_password_recovery_change(text, uuid),
  public.finish_password_recovery_code(text, uuid, boolean) to service_role;
