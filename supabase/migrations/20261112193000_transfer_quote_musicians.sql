begin;

create function private.transfer_quote_musicians(p_event_id bigint, p_band_id bigint)
returns void language sql security invoker set search_path = '' as $$
  with target as (
    select e.id, e.band_id, e.created_by, a.option_id
    from public.events e
    join public.quote_acceptances a on a.id = e.acceptance_id and a.band_id = e.band_id
    where e.id = p_event_id and e.band_id = p_band_id
      and e.operational_status in ('pending', 'confirmed')
    for update of e
  ), transferred as (
    insert into public.event_participations (band_id, event_id, member_id, agreed_fee_cop, budget_person_id, created_by)
    select e.band_id, e.id, b.member_id, b.cost_cop, b.id, e.created_by
    from target e
    join public.quote_budget_people b on b.option_id = e.option_id and b.band_id = e.band_id
    join public.members m on m.id = b.member_id and m.band_id = e.band_id
    where m.is_active and m.archived_at is null
      and not exists (
        select 1 from public.quote_budget_person_roles r
        where r.budget_person_id = b.id and r.band_id = e.band_id
          and not exists (
            select 1 from public.member_roles mr
            where mr.member_id = m.id and mr.role_id = r.role_id and mr.band_id = e.band_id
          )
      )
    order by b.id
    -- A manually assigned member or budget row already owns its place in the event.
    on conflict do nothing
    returning id, band_id, budget_person_id
  )
  insert into public.event_participation_roles (band_id, participation_id, role_id)
  select p.band_id, p.id, r.role_id
  from transferred p
  join public.quote_budget_person_roles r on r.budget_person_id = p.budget_person_id and r.band_id = p.band_id;
$$;
revoke all on function private.transfer_quote_musicians(bigint, bigint) from public, anon, authenticated;

create or replace function public.accept_quote_option(requested_quote_id bigint, requested_option_id bigint, requested_advance_waived boolean default false)
returns bigint language plpgsql security definer set search_path = '' as $$
declare owner_band bigint; q public.quotes%rowtype; r public.quote_revisions%rowtype; o public.quote_options%rowtype; accepted_id bigint; event_id bigint;
begin
  select band_id into owner_band from public.app_users where user_id = (select auth.uid()) and is_active and role = 'owner';
  if owner_band is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  select * into q from public.quotes where id = requested_quote_id and band_id = owner_band for update;
  if q.id is null or q.status <> 'sent' then raise exception 'Emite la cotización antes de aceptarla'; end if;
  select * into r from public.quote_revisions where quote_id = q.id and revision_number = q.current_revision_number;
  select * into o from public.quote_options where id = requested_option_id and revision_id = r.id and band_id = owner_band;
  if o.id is null or r.issued_at is null then raise exception 'Propuesta no disponible'; end if;
  insert into public.quote_acceptances (band_id, quote_id, revision_id, option_id, advance_waived)
  values (owner_band, q.id, r.id, o.id, requested_advance_waived) returning id into accepted_id;
  insert into public.events (band_id, client_id, acceptance_id, event_number, occasion, agreed_price_cop, operational_status, event_date, starts_at, timezone, half_tanda_units, break_minutes, venue, address, promised_balance_on, internal_notes)
  values (owner_band, q.client_id, accepted_id, public.next_document_number('event'), r.occasion, o.price_cop, 'confirmed', r.event_date, r.starts_at, r.timezone, o.half_tanda_units, o.break_minutes, r.venue, r.address, o.promised_balance_on, r.internal_notes)
  returning id into event_id;
  perform private.transfer_quote_musicians(event_id, owner_band);
  insert into public.event_expenses (band_id, event_id, category_id, description, payee_name, estimated_amount_cop)
  select owner_band, event_id, category_id, description, 'Por definir', amount_cop from public.quote_estimated_expenses where option_id = o.id;
  update public.quotes set status = 'accepted', accepted_at = statement_timestamp() where id = q.id;
  return event_id;
end;
$$;
revoke all on function public.accept_quote_option(bigint, bigint, boolean) from public, anon;
grant execute on function public.accept_quote_option(bigint, bigint, boolean) to authenticated;

do $$
declare existing_event record;
begin
  for existing_event in
    select id, band_id from public.events
    where acceptance_id is not null and operational_status in ('pending', 'confirmed')
    order by id
  loop
    perform private.transfer_quote_musicians(existing_event.id, existing_event.band_id);
  end loop;
end;
$$;

commit;
