begin;

revoke update (event_date, starts_at, venue, address) on public.events from authenticated;
drop trigger record_reschedule_activity on public.event_reschedules;

create function private.reschedule_event(
  requested_event_id bigint, requested_event_date date, requested_starts_at timestamptz,
  requested_venue text, requested_address text, requested_reason text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  event_row public.events%rowtype;
  venue_text text := trim(requested_venue);
  address_text text := nullif(trim(requested_address), '');
  reason_text text := trim(requested_reason);
begin
  if requested_event_date is null or (requested_starts_at at time zone 'America/Bogota')::date <> requested_event_date
    or coalesce(char_length(venue_text), 0) not between 2 and 180 or char_length(address_text) > 240
    or coalesce(char_length(reason_text), 0) not between 3 and 500 then
    raise exception 'Revisa la fecha, el lugar y el motivo de la reprogramación.' using errcode = '22023';
  end if;
  event_row := private.lock_owner_event(requested_event_id);
  if event_row.operational_status not in ('pending', 'confirmed') or event_row.financial_status = 'closed' then
    raise exception 'El evento ya no admite reprogramaciones.' using errcode = '23514';
  end if;
  if (event_row.event_date, event_row.starts_at, event_row.venue, event_row.address)
    is not distinct from (requested_event_date, requested_starts_at, venue_text, address_text) then
    return;
  end if;

  insert into public.event_reschedules(band_id, event_id, previous_event_date, previous_starts_at,
    new_event_date, new_starts_at, reason)
  values (event_row.band_id, event_row.id, event_row.event_date, event_row.starts_at,
    requested_event_date, requested_starts_at, reason_text);
  update public.events set event_date = requested_event_date, starts_at = requested_starts_at,
    venue = venue_text, address = address_text
  where id = event_row.id and band_id = event_row.band_id;
end;
$$;
revoke all on function private.reschedule_event(bigint, date, timestamptz, text, text, text) from public, anon;
grant execute on function private.reschedule_event(bigint, date, timestamptz, text, text, text) to authenticated;

create function public.reschedule_event(
  requested_event_id bigint, requested_event_date date, requested_starts_at timestamptz,
  requested_venue text, requested_address text, requested_reason text
) returns void language sql security invoker set search_path = '' as $$
  select private.reschedule_event($1, $2, $3, $4, $5, $6);
$$;
revoke all on function public.reschedule_event(bigint, date, timestamptz, text, text, text) from public, anon;
grant execute on function public.reschedule_event(bigint, date, timestamptz, text, text, text) to authenticated;

-- An assigned budget position can be accounted for as present or absent.
create or replace function private.check_event_budget_assignment()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.operational_status = 'performed' and old.operational_status <> 'performed' and exists (
    select 1 from public.quote_acceptances a join public.quote_budget_people b on b.option_id = a.option_id
    where a.id = new.acceptance_id and a.band_id = new.band_id and not exists (
      select 1 from public.event_participations p where p.event_id = new.id and p.band_id = new.band_id
        and p.budget_person_id = b.id and p.participation_status in ('performed', 'absent')
    )
  ) then raise exception 'Faltan integrantes por asignar antes de realizar el evento.' using errcode = '23514'; end if;
  return new;
end;
$$;

alter function public.finish_event(bigint) rename to commit_event_payroll;
alter function public.commit_event_payroll(bigint) set schema private;
revoke all on function private.commit_event_payroll(bigint) from public, anon, authenticated;

create function private.finish_event_with_attendance(
  requested_event_id bigint, performed_participant_ids bigint[], absent_participant_ids bigint[], expected_roster jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  event_row public.events%rowtype;
  reported_ids bigint[] := performed_participant_ids || absent_participant_ids;
  open_count integer;
  reported_count integer;
begin
  event_row := private.lock_owner_event(requested_event_id);
  if event_row.operational_status = 'performed' then return; end if;
  if event_row.operational_status = 'cancelled' then
    raise exception 'El evento está cancelado.' using errcode = '23514';
  end if;
  if event_row.financial_status = 'closed' then
    raise exception 'Las cuentas del evento están cerradas.' using errcode = '23514';
  end if;

  if performed_participant_ids is null and absent_participant_ids is null then
    if exists (select 1 from public.event_participations where event_id = event_row.id
      and band_id = event_row.band_id and participation_status = 'assigned') then
      raise exception 'Confirma quiénes participaron antes de finalizar el evento.' using errcode = '23514';
    end if;
  else
    select count(*), count(*) filter (where id = any(reported_ids)
      and expected_roster->>(id::text) = member_id::text || ':' || agreed_fee_cop::text) into open_count, reported_count
    from public.event_participations where event_id = event_row.id and band_id = event_row.band_id
      and participation_status in ('assigned', 'confirmed');
    if cardinality(reported_ids) <> open_count or reported_count <> open_count then
      raise exception 'Comprueba la asistencia de todos los músicos en la nómina actualizada.' using errcode = '23514';
    end if;

    update public.event_participations set participation_status = 'confirmed',
      confirmed_at = coalesce(confirmed_at, statement_timestamp())
    where event_id = event_row.id and band_id = event_row.band_id and id = any(performed_participant_ids);
    update public.event_participations set participation_status = 'absent'
    where event_id = event_row.id and band_id = event_row.band_id and id = any(absent_participant_ids);
  end if;

  if not exists (select 1 from public.event_participations where event_id = event_row.id
    and band_id = event_row.band_id and participation_status in ('confirmed', 'performed')) then
    raise exception 'Confirma al menos un músico que haya participado.' using errcode = '23514';
  end if;
  perform private.commit_event_payroll(event_row.id);
end;
$$;
revoke all on function private.finish_event_with_attendance(bigint, bigint[], bigint[], jsonb) from public, anon;
grant execute on function private.finish_event_with_attendance(bigint, bigint[], bigint[], jsonb) to authenticated;

create function public.finish_event(requested_event_id bigint)
returns void language sql security invoker set search_path = '' as $$
  select private.finish_event_with_attendance($1, null, null, null);
$$;
revoke all on function public.finish_event(bigint) from public, anon;
grant execute on function public.finish_event(bigint) to authenticated;

create function public.finish_event_with_attendance(
  requested_event_id bigint, performed_participant_ids bigint[], absent_participant_ids bigint[], expected_roster jsonb
) returns void language sql security invoker set search_path = '' as $$
  select private.finish_event_with_attendance($1, coalesce($2, '{}'::bigint[]), coalesce($3, '{}'::bigint[]), $4);
$$;
revoke all on function public.finish_event_with_attendance(bigint, bigint[], bigint[], jsonb) from public, anon;
grant execute on function public.finish_event_with_attendance(bigint, bigint[], bigint[], jsonb) to authenticated;

commit;
