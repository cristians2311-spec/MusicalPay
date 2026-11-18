begin;

-- A draft header can still be created by the legacy draft RPC. Issuance and
-- acceptance own all changes to its commercial status.
revoke insert, update, truncate on table public.quotes from public, anon, authenticated;
grant insert (band_id, client_id, current_revision_number) on public.quotes to authenticated;

alter function public.save_quote_budget(bigint, jsonb) set schema private;
alter function private.save_quote_budget(bigint, jsonb) security definer;
create function public.save_quote_budget(p_quote_id bigint, p_payload jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
begin
  if p_quote_id is not null and p_payload->>'baseRevisionNumber' is null then
    raise exception 'La cotización cambió; actualiza antes de guardar.' using errcode = '22023';
  end if;
  return private.save_quote_budget(p_quote_id, p_payload);
end;
$$;
revoke all on function public.save_quote_budget(bigint, jsonb) from public, anon;
grant execute on function public.save_quote_budget(bigint, jsonb) to authenticated;

-- Preserve historical options while rejecting impossible requirements on new drafts.
alter table public.quote_options add constraint quote_options_advance_within_price
check (required_advance_cop <= price_cop) not valid;

revoke insert, update, delete, truncate on table
  public.quote_acceptances, public.collections, public.payments, public.payment_allocations,
  public.refunds, public.obligations, public.financial_corrections, public.financial_reviews,
  public.event_reschedules, public.event_slots, public.event_slot_assignments,
  public.event_participations, public.event_participation_roles, public.event_expenses
from public, anon, authenticated;
revoke update (status, updated_at) on public.obligations from public, anon, authenticated;
revoke update (ended_at, replacement_reason) on public.event_slot_assignments from public, anon, authenticated;

revoke insert, update, delete, truncate on public.events from public, anon, authenticated;
grant insert (band_id, client_id, event_number, occasion, agreed_price_cop, event_date,
  starts_at, half_tanda_units, break_minutes, venue, address, internal_notes) on public.events to authenticated;
grant update (event_date, starts_at, venue, address) on public.events to authenticated;
alter policy events_update_owner on public.events
  using ((select private.is_band_owner(band_id)) and operational_status in ('pending', 'confirmed'))
  with check ((select private.is_band_owner(band_id)) and operational_status in ('pending', 'confirmed'));

-- Keep the existing receipt validations and signature behind a narrow RPC.
alter function public.register_event_collection(bigint, bigint, bigint, date, text, text, uuid) set schema private;
alter function private.register_event_collection(bigint, bigint, bigint, date, text, text, uuid) security definer;

create function public.register_event_collection(
  requested_event_id bigint, requested_amount_cop bigint, requested_payment_method_id bigint,
  requested_received_on date, requested_reference text, requested_notes text, requested_idempotency_key uuid
) returns bigint language sql security invoker set search_path = '' as $$
  select private.register_event_collection($1, $2, $3, $4, $5, $6, $7);
$$;
revoke all on function public.register_event_collection(bigint, bigint, bigint, date, text, text, uuid) from public, anon;
grant execute on function public.register_event_collection(bigint, bigint, bigint, date, text, text, uuid) to authenticated;

create function private.prevent_collection_after_financial_close()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  current_status text;
begin
  select financial_status into current_status from public.events
  where id = new.event_id and band_id = new.band_id for update;
  if current_status = 'closed' then
    raise exception 'Las cuentas del evento están cerradas.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_collection_after_financial_close() from public, anon, authenticated;
create trigger collections_require_open_event before insert on public.collections
for each row execute function private.prevent_collection_after_financial_close();

create function private.create_event_from_quote(
  owner_band bigint, requested_quote_id bigint, requested_option_id bigint, advance_amount_cop bigint
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  q public.quotes%rowtype;
  r public.quote_revisions%rowtype;
  o public.quote_options%rowtype;
  accepted_id bigint;
  event_id bigint;
begin
  select * into q from public.quotes where id = requested_quote_id and band_id = owner_band for update;
  if q.id is null or q.status <> 'sent' then
    raise exception 'Emite la cotización antes de aceptarla.' using errcode = '22023';
  end if;
  select * into r from public.quote_revisions
  where quote_id = q.id and revision_number = q.current_revision_number and band_id = owner_band;
  select * into o from public.quote_options where id = requested_option_id and revision_id = r.id and band_id = owner_band;
  if o.id is null or r.issued_at is null then
    raise exception 'La propuesta no está disponible.' using errcode = 'P0002';
  end if;
  if r.expires_on is null or r.expires_on < (statement_timestamp() at time zone 'America/Bogota')::date then
    raise exception 'La cotización venció. Emite una revisión antes de aceptarla.' using errcode = '23514';
  end if;
  if coalesce(advance_amount_cop, 0) < coalesce(o.required_advance_cop, 0) then
    raise exception 'Registra el anticipo mínimo solicitado en la propuesta.' using errcode = '23514';
  end if;

  insert into public.quote_acceptances (band_id, quote_id, revision_id, option_id)
  values (owner_band, q.id, r.id, o.id) returning id into accepted_id;
  insert into public.events (band_id, client_id, acceptance_id, event_number, occasion, agreed_price_cop,
    operational_status, event_date, starts_at, timezone, half_tanda_units, break_minutes, venue,
    address, promised_balance_on, internal_notes)
  values (owner_band, q.client_id, accepted_id, public.next_document_number('event'), r.occasion,
    o.price_cop, 'confirmed', r.event_date, r.starts_at, r.timezone, o.half_tanda_units, o.break_minutes,
    r.venue, r.address, o.promised_balance_on, r.internal_notes)
  returning id into event_id;
  perform private.transfer_quote_musicians(event_id, owner_band);
  insert into public.event_expenses (band_id, event_id, category_id, description, payee_name, estimated_amount_cop)
  select owner_band, event_id, category_id, description, 'Por definir', amount_cop
  from public.quote_estimated_expenses where option_id = o.id and band_id = owner_band;
  update public.quotes set status = 'accepted', accepted_at = statement_timestamp()
  where id = q.id and band_id = owner_band;
  return event_id;
end;
$$;
revoke all on function private.create_event_from_quote(bigint, bigint, bigint, bigint) from public, anon, authenticated;

create function private.accept_quote_option(
  requested_quote_id bigint, requested_option_id bigint, requested_advance_waived boolean
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  owner_band bigint;
begin
  select band_id into owner_band from public.app_users where user_id = (select auth.uid()) and is_active and role = 'owner';
  if owner_band is null then raise exception 'No autorizado.' using errcode = '42501'; end if;
  if requested_advance_waived is true then
    raise exception 'El anticipo solicitado se debe registrar al aceptar la cotización.' using errcode = '23514';
  end if;
  return private.create_event_from_quote(owner_band, requested_quote_id, requested_option_id, null);
end;
$$;
revoke all on function private.accept_quote_option(bigint, bigint, boolean) from public, anon;
grant execute on function private.accept_quote_option(bigint, bigint, boolean) to authenticated;

create or replace function public.accept_quote_option(
  requested_quote_id bigint, requested_option_id bigint, requested_advance_waived boolean default false
) returns bigint language sql security invoker set search_path = '' as $$
  select private.accept_quote_option($1, $2, $3);
$$;

create function private.accept_quote_with_advance(
  requested_quote_id bigint, requested_option_id bigint, requested_amount_cop bigint,
  requested_payment_method_id bigint, requested_received_on date, requested_idempotency_key uuid
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  owner_band bigint;
  quote_status text;
  event_id bigint;
begin
  select band_id into owner_band from public.app_users where user_id = (select auth.uid()) and is_active and role = 'owner';
  if owner_band is null then raise exception 'No autorizado.' using errcode = '42501'; end if;
  select status into quote_status from public.quotes
  where id = requested_quote_id and band_id = owner_band for update;
  if not found then raise exception 'La cotización no está disponible.' using errcode = 'P0002'; end if;

  if quote_status = 'accepted' then
    select e.id into event_id from public.quote_acceptances a
    join public.events e on e.acceptance_id = a.id and e.band_id = a.band_id
    join public.collections c on c.event_id = e.id and c.band_id = e.band_id
    where a.band_id = owner_band and a.quote_id = requested_quote_id and a.option_id = requested_option_id
      and c.idempotency_key = requested_idempotency_key and c.amount_cop = requested_amount_cop
      and c.payment_method_id = requested_payment_method_id and c.received_on = requested_received_on;
    if found then return event_id; end if;
    raise exception 'La cotización ya fue aceptada. Abre el evento para registrar otro cobro.' using errcode = '22023';
  end if;

  event_id := private.create_event_from_quote(owner_band, requested_quote_id, requested_option_id, requested_amount_cop);
  perform private.register_event_collection(event_id, requested_amount_cop, requested_payment_method_id,
    requested_received_on, null, 'Anticipo al aceptar la cotización', requested_idempotency_key);
  return event_id;
end;
$$;
revoke all on function private.accept_quote_with_advance(bigint, bigint, bigint, bigint, date, uuid) from public, anon;
grant execute on function private.accept_quote_with_advance(bigint, bigint, bigint, bigint, date, uuid) to authenticated;

create or replace function public.accept_quote_with_advance(
  requested_quote_id bigint, requested_option_id bigint, requested_amount_cop bigint,
  requested_payment_method_id bigint, requested_received_on date, requested_idempotency_key uuid
) returns bigint language sql security invoker set search_path = '' as $$
  select private.accept_quote_with_advance($1, $2, $3, $4, $5, $6);
$$;

-- The event row is the shared lock used by payroll, cancellation and later writes.
create function private.lock_owner_event(requested_event_id bigint)
returns public.events language plpgsql security invoker set search_path = '' as $$
declare
  owner_band bigint;
  event_row public.events%rowtype;
begin
  select band_id into owner_band from public.app_users where user_id = (select auth.uid()) and is_active and role = 'owner';
  if owner_band is null then raise exception 'No autorizado.' using errcode = '42501'; end if;
  select * into event_row from public.events where id = requested_event_id and band_id = owner_band for update;
  if not found then raise exception 'El evento no está disponible.' using errcode = 'P0002'; end if;
  return event_row;
end;
$$;
revoke all on function private.lock_owner_event(bigint) from public, anon, authenticated;

create function private.assign_budget_member(p_event_id bigint, p_budget_person_id bigint, p_member_id bigint, p_fee bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  event_row public.events%rowtype;
  planned_id bigint;
  participant_id bigint;
begin
  event_row := private.lock_owner_event(p_event_id);
  if event_row.operational_status not in ('pending', 'confirmed') or event_row.financial_status = 'closed' then
    raise exception 'El evento ya no admite cambios de músicos.' using errcode = '23514';
  end if;
  if p_fee is null or p_fee not between 0 and 999999999 then
    raise exception 'Pago inválido.' using errcode = '22023';
  end if;
  select p.id into planned_id from public.quote_budget_people p
  join public.quote_acceptances a on a.option_id = p.option_id and a.band_id = p.band_id
  where p.id = p_budget_person_id and a.id = event_row.acceptance_id and p.band_id = event_row.band_id;
  if not found then raise exception 'Integrante fuera del presupuesto del evento.' using errcode = '22023'; end if;

  perform 1 from public.members where id = p_member_id and band_id = event_row.band_id and is_active and archived_at is null for share;
  if not found then raise exception 'Músico no disponible.' using errcode = '22023'; end if;
  if exists (select 1 from public.quote_budget_person_roles r where r.budget_person_id = planned_id and not exists (
    select 1 from public.member_roles m where m.member_id = p_member_id and m.role_id = r.role_id and m.band_id = event_row.band_id
  )) then raise exception 'El músico no cubre todos los roles.' using errcode = '22023'; end if;

  update public.event_participations set member_id = p_member_id, agreed_fee_cop = p_fee
  where event_id = event_row.id and band_id = event_row.band_id and budget_person_id = planned_id;
  if not found then
    insert into public.event_participations (band_id, event_id, member_id, agreed_fee_cop, budget_person_id)
    values (event_row.band_id, event_row.id, p_member_id, p_fee, planned_id) returning id into participant_id;
    insert into public.event_participation_roles (band_id, participation_id, role_id)
    select event_row.band_id, participant_id, role_id from public.quote_budget_person_roles where budget_person_id = planned_id;
  end if;
end;
$$;
revoke all on function private.assign_budget_member(bigint, bigint, bigint, bigint) from public, anon;
grant execute on function private.assign_budget_member(bigint, bigint, bigint, bigint) to authenticated;

create or replace function public.assign_budget_member(p_event_id bigint, p_budget_person_id bigint, p_member_id bigint, p_fee bigint)
returns void language sql security invoker set search_path = '' as $$
  select private.assign_budget_member($1, $2, $3, $4);
$$;

create function private.add_event_participation(
  requested_event_id bigint, requested_member_id bigint, requested_role_id bigint,
  requested_fee_cop bigint, requested_notes text
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  event_row public.events%rowtype;
  participation_id bigint;
begin
  if requested_fee_cop is null or requested_fee_cop not between 0 and 9000000000
    or char_length(trim(requested_notes)) > 1000 then
    raise exception 'Revisa el valor y las notas de la participación.' using errcode = '22023';
  end if;
  event_row := private.lock_owner_event(requested_event_id);
  if event_row.operational_status not in ('pending', 'confirmed') or event_row.financial_status = 'closed' then
    raise exception 'Este evento ya no admite cambios de músicos.' using errcode = '23514';
  end if;

  perform 1 from public.member_roles mr
  join public.members m on m.id = mr.member_id and m.band_id = mr.band_id
  join public.roles r on r.id = mr.role_id and r.band_id = mr.band_id
  where mr.band_id = event_row.band_id and m.id = requested_member_id and r.id = requested_role_id
    and m.is_active and m.archived_at is null and r.is_active
  for share of mr, m, r;
  if not found then raise exception 'El músico no tiene disponible ese rol.' using errcode = '22023'; end if;

  insert into public.event_participations (band_id, event_id, member_id, agreed_fee_cop, notes)
  values (event_row.band_id, event_row.id, requested_member_id, requested_fee_cop, nullif(trim(requested_notes), ''))
  returning id into participation_id;
  insert into public.event_participation_roles (band_id, participation_id, role_id)
  values (event_row.band_id, participation_id, requested_role_id);
  return participation_id;
end;
$$;
revoke all on function private.add_event_participation(bigint, bigint, bigint, bigint, text) from public, anon;
grant execute on function private.add_event_participation(bigint, bigint, bigint, bigint, text) to authenticated;

create function public.add_event_participation(
  requested_event_id bigint, requested_member_id bigint, requested_role_id bigint,
  requested_fee_cop bigint, requested_notes text
) returns bigint language sql security invoker set search_path = '' as $$
  select private.add_event_participation($1, $2, $3, $4, $5);
$$;
revoke all on function public.add_event_participation(bigint, bigint, bigint, bigint, text) from public, anon;
grant execute on function public.add_event_participation(bigint, bigint, bigint, bigint, text) to authenticated;

create function private.register_event_expense(
  requested_event_id bigint, requested_category_id bigint, requested_description text, requested_payee_name text,
  requested_amount_cop bigint, requested_expense_date date, requested_notes text, requested_expense_id bigint
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  event_row public.events%rowtype;
  expense_id bigint;
begin
  if requested_amount_cop is null or requested_amount_cop not between 0 and 9000000000
    or requested_expense_date is null or char_length(trim(requested_notes)) > 1000
    or coalesce(char_length(trim(requested_description)), 0) not between 2 and 240
    or coalesce(char_length(trim(requested_payee_name)), 0) not between 2 and 160 then
    raise exception 'Revisa los datos del gasto.' using errcode = '22023';
  end if;
  event_row := private.lock_owner_event(requested_event_id);
  if event_row.operational_status = 'cancelled' or event_row.financial_status = 'closed' then
    raise exception 'El evento está cancelado o sus cuentas están cerradas.' using errcode = '23514';
  end if;
  perform 1 from public.expense_categories
  where id = requested_category_id and band_id = event_row.band_id and is_active for share;
  if not found then raise exception 'La categoría no está disponible.' using errcode = '22023'; end if;

  if requested_expense_id is null then
    insert into public.event_expenses (band_id, event_id, category_id, description, payee_name, actual_amount_cop, expense_date, notes)
    values (event_row.band_id, event_row.id, requested_category_id, trim(requested_description), trim(requested_payee_name),
      requested_amount_cop, requested_expense_date, nullif(trim(requested_notes), '')) returning id into expense_id;
  else
    update public.event_expenses set category_id = requested_category_id, description = trim(requested_description),
      payee_name = trim(requested_payee_name), actual_amount_cop = requested_amount_cop,
      expense_date = requested_expense_date, notes = nullif(trim(requested_notes), '')
    where id = requested_expense_id and event_id = event_row.id and band_id = event_row.band_id and actual_amount_cop is null
    returning id into expense_id;
    if not found then raise exception 'El gasto ya se registró o no está disponible.' using errcode = 'P0002'; end if;
  end if;
  return expense_id;
end;
$$;
revoke all on function private.register_event_expense(bigint, bigint, text, text, bigint, date, text, bigint) from public, anon;
grant execute on function private.register_event_expense(bigint, bigint, text, text, bigint, date, text, bigint) to authenticated;

create function public.register_event_expense(
  requested_event_id bigint, requested_category_id bigint, requested_description text, requested_payee_name text,
  requested_amount_cop bigint, requested_expense_date date, requested_notes text, requested_expense_id bigint
) returns bigint language sql security invoker set search_path = '' as $$
  select private.register_event_expense($1, $2, $3, $4, $5, $6, $7, $8);
$$;
revoke all on function public.register_event_expense(bigint, bigint, text, text, bigint, date, text, bigint) from public, anon;
grant execute on function public.register_event_expense(bigint, bigint, text, text, bigint, date, text, bigint) to authenticated;

-- Database maintenance can remove a row without an application user in its session.
alter table public.audit_log alter column actor_id drop not null;

create function private.record_event_detail_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  action_name text;
  details jsonb;
  related_event_id bigint;
  activity_reason text;
begin
  if tg_op = 'UPDATE' then
    action_name := 'event_schedule_changed';
    related_event_id := old.id;
    details := jsonb_build_object('previous_event_date', old.event_date, 'event_date', new.event_date,
      'previous_starts_at', old.starts_at, 'starts_at', new.starts_at, 'previous_venue', old.venue,
      'venue', new.venue, 'address_changed', old.address is distinct from new.address);
    select reason into activity_reason from public.event_reschedules
    where band_id = old.band_id and event_id = old.id and changed_at = statement_timestamp()
      and changed_by = (select auth.uid()) and previous_event_date = old.event_date and new_event_date = new.event_date
      and previous_starts_at is not distinct from old.starts_at and new_starts_at is not distinct from new.starts_at
    order by id desc limit 1;
  elsif tg_table_name = 'event_participations' then
    action_name := 'participation_removed';
    related_event_id := old.event_id;
    details := jsonb_build_object('member_id', old.member_id, 'amount_cop', old.agreed_fee_cop);
  else
    action_name := 'expense_removed';
    related_event_id := old.event_id;
    details := jsonb_build_object('amount_cop', coalesce(old.actual_amount_cop, old.estimated_amount_cop));
  end if;
  insert into public.audit_log(band_id, event_id, action, target_type, target_id, reason, change_summary, actor_id)
  values (old.band_id, related_event_id, action_name, tg_table_name, old.id, activity_reason, details, (select auth.uid()));
  return null;
end;
$$;
revoke all on function private.record_event_detail_activity() from public, anon, authenticated;

create trigger record_event_schedule_activity after update of event_date, starts_at, venue, address on public.events
for each row when ((old.event_date, old.starts_at, old.venue, old.address) is distinct from (new.event_date, new.starts_at, new.venue, new.address))
execute function private.record_event_detail_activity();
create trigger record_participation_removal_activity after delete on public.event_participations
for each row execute function private.record_event_detail_activity();
create trigger record_expense_removal_activity after delete on public.event_expenses
for each row execute function private.record_event_detail_activity();

commit;
