begin;

create function private.apply_default_formation(requested_event_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  event_row public.events%rowtype;
  people jsonb;
  person jsonb;
  musician_id bigint;
  fee_cop bigint;
  role_ids bigint[];
  eligible_roles bigint[];
  new_participation_id bigint;
  assigned_count integer := 0;
begin
  event_row := private.lock_owner_event(requested_event_id);
  if event_row.acceptance_id is not null or event_row.operational_status <> 'pending'
    or event_row.financial_status = 'closed' or exists (
      select 1 from public.event_participations p where p.event_id = event_row.id and p.band_id = event_row.band_id
    ) then
    raise exception 'La formación habitual solo se aplica a eventos manuales pendientes sin músicos asignados.' using errcode = '23514';
  end if;

  select f.budget->'people' into people
  from public.formations f
  where f.band_id = event_row.band_id and f.is_default and f.is_active
  for share of f;
  if jsonb_typeof(people) is distinct from 'array' then
    return jsonb_build_object('assigned', 0, 'skipped', 0);
  end if;
  if jsonb_array_length(people) > 40 then
    raise exception 'Revisa el número de integrantes de la formación habitual.' using errcode = '22023';
  end if;

  for person in select value from jsonb_array_elements(people) loop
    if jsonb_typeof(person->'roleIds') is distinct from 'array' then continue; end if;
    if jsonb_array_length(person->'roleIds') not between 1 and 20 then continue; end if;
    begin
      musician_id := nullif(person->>'memberId', '')::bigint;
      fee_cop := (person->>'costCop')::bigint;
      select array_agg(distinct value::bigint order by value::bigint) into role_ids
      from jsonb_array_elements_text(person->'roleIds');
    exception when invalid_text_representation or numeric_value_out_of_range then
      continue;
    end;
    if musician_id is null or musician_id <= 0 or fee_cop is null or fee_cop not between 0 and 999999999
      or exists (
        select 1 from public.event_participations p
        where p.event_id = event_row.id and p.band_id = event_row.band_id and p.member_id = musician_id
      ) then continue; end if;

    select array(
      select r.id from public.member_roles mr
      join public.members m on m.id = mr.member_id and m.band_id = mr.band_id
      join public.roles r on r.id = mr.role_id and r.band_id = mr.band_id
      where mr.band_id = event_row.band_id and m.id = musician_id and r.id = any(role_ids)
        and m.is_active and m.archived_at is null and r.is_active
      order by r.id
      for share of mr, m, r
    ) into eligible_roles;
    if eligible_roles is distinct from role_ids then continue; end if;

    new_participation_id := private.add_event_participation(event_row.id, musician_id, role_ids[1], fee_cop, null);
    insert into public.event_participation_roles (band_id, participation_id, role_id)
    select event_row.band_id, new_participation_id, r.role_id
    from unnest(role_ids) as r(role_id)
    where r.role_id <> role_ids[1];
    assigned_count := assigned_count + 1;
  end loop;

  return jsonb_build_object('assigned', assigned_count, 'skipped', jsonb_array_length(people) - assigned_count);
end;
$$;
revoke all on function private.apply_default_formation(bigint) from public, anon;
grant execute on function private.apply_default_formation(bigint) to authenticated;

create function public.apply_default_formation(requested_event_id bigint)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.apply_default_formation($1);
$$;
revoke all on function public.apply_default_formation(bigint) from public, anon;
grant execute on function public.apply_default_formation(bigint) to authenticated;

commit;
