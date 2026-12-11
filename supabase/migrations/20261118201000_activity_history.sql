begin;

-- El dato de auditoría nace en la misma transacción del movimiento.
drop policy audit_log_insert_owner on public.audit_log;
revoke insert on public.audit_log from authenticated;

create or replace function public.assign_budget_member(p_event_id bigint,p_budget_person_id bigint,p_member_id bigint,p_fee bigint)
returns void language plpgsql security invoker set search_path='' as $$
declare owner_band bigint; e public.events%rowtype; planned public.quote_budget_people%rowtype; participation public.event_participations%rowtype; new_id bigint;
begin
  select band_id into owner_band from public.app_users where user_id=(select auth.uid()) and is_active and role='owner';
  if owner_band is null then raise exception 'No autorizado' using errcode='42501'; end if;
  select * into e from public.events where id=p_event_id and band_id=owner_band for update;
  if e.id is null or e.operational_status in ('performed','cancelled') then raise exception 'El evento realizado o cancelado no admite cambios'; end if;
  select p.* into planned from public.quote_budget_people p join public.quote_acceptances a on a.option_id=p.option_id where p.id=p_budget_person_id and a.id=e.acceptance_id and p.band_id=owner_band;
  if planned.id is null then raise exception 'Integrante fuera del presupuesto del evento'; end if;
  if p_fee is null or p_fee<0 or p_fee>999999999 then raise exception 'Pago inválido'; end if;
  if not exists(select 1 from public.members where id=p_member_id and band_id=owner_band and is_active and archived_at is null) then raise exception 'Músico no disponible'; end if;
  if exists(select 1 from public.quote_budget_person_roles r where r.budget_person_id=planned.id and not exists(select 1 from public.member_roles m where m.member_id=p_member_id and m.role_id=r.role_id and m.band_id=owner_band)) then raise exception 'El músico no cubre todos los roles'; end if;
  select * into participation from public.event_participations where event_id=e.id and budget_person_id=planned.id;
  if participation.id is null then
    insert into public.event_participations(band_id,event_id,member_id,agreed_fee_cop,budget_person_id) values(owner_band,e.id,p_member_id,p_fee,planned.id) returning id into new_id;
    insert into public.event_participation_roles(band_id,participation_id,role_id) select owner_band,new_id,role_id from public.quote_budget_person_roles where budget_person_id=planned.id;
  else
    update public.event_participations set member_id=p_member_id,agreed_fee_cop=p_fee where id=participation.id;
  end if;
end;
$$;

create function private.record_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  action_name text;
  related_event bigint;
  target_key bigint;
  change_reason text;
  details jsonb := '{}'::jsonb;
begin
  if actor is null then return new; end if;
  target_key := (to_jsonb(new)->>'id')::bigint;

  case tg_table_name
    when 'quotes' then
      if old.status = new.status or new.status = 'draft' then return new; end if;
      action_name := 'quote_' || new.status;
      details := jsonb_build_object('number', new.quote_number, 'revision', new.current_revision_number);
    when 'events' then
      related_event := new.id;
      if tg_op = 'INSERT' then
        action_name := 'event_created';
      elsif old.operational_status <> new.operational_status then
        action_name := 'event_' || new.operational_status;
        change_reason := new.cancellation_reason;
      elsif old.financial_status <> new.financial_status then
        action_name := 'event_finance_' || new.financial_status;
      elsif old.agreed_price_cop <> new.agreed_price_cop then
        action_name := 'event_price_changed';
        details := jsonb_build_object('previous_amount_cop', old.agreed_price_cop, 'amount_cop', new.agreed_price_cop);
      else
        return new;
      end if;
    when 'event_reschedules' then
      action_name := 'event_rescheduled';
      related_event := new.event_id;
      change_reason := new.reason;
    when 'event_participations' then
      related_event := new.event_id;
      if tg_op = 'INSERT' then
        action_name := 'participation_assigned';
      elsif old.member_id <> new.member_id or old.agreed_fee_cop <> new.agreed_fee_cop
        or (old.participation_status <> new.participation_status and new.participation_status in ('absent', 'replaced')) then
        action_name := 'participation_updated';
        details := jsonb_build_object('previous_member_id', old.member_id, 'previous_amount_cop', old.agreed_fee_cop);
      else
        return new;
      end if;
      details := details || jsonb_build_object('member_id', new.member_id, 'amount_cop', new.agreed_fee_cop);
    when 'event_expenses' then
      if new.actual_amount_cop is null or (tg_op = 'UPDATE' and new.actual_amount_cop is not distinct from old.actual_amount_cop) then
        return new;
      end if;
      action_name := 'expense_recorded';
      related_event := new.event_id;
      details := jsonb_build_object('amount_cop', new.actual_amount_cop);
    when 'collections', 'refunds', 'payments', 'payment_allocations' then
      action_name := tg_table_name || '_recorded';
      details := jsonb_build_object('amount_cop', new.amount_cop);
      if tg_table_name in ('collections', 'refunds') then
        related_event := new.event_id;
        if tg_table_name = 'refunds' then change_reason := new.reason; end if;
      elsif tg_table_name = 'payment_allocations' then
        select event_id into related_event from public.obligations where id = new.obligation_id and band_id = new.band_id;
      end if;
    when 'financial_corrections' then
      action_name := 'financial_correction_recorded';
      related_event := new.event_id;
      change_reason := new.reason;
    when 'clients', 'members' then
      if old.name is not distinct from new.name and old.phone is not distinct from new.phone
        and old.archived_at is not distinct from new.archived_at then return new; end if;
      action_name := tg_table_name || '_updated';
      details := jsonb_build_object(
        'name_changed', old.name is distinct from new.name,
        'phone_changed', old.phone is distinct from new.phone,
        'archive_changed', old.archived_at is distinct from new.archived_at
      );
    when 'member_payment_details' then
      if tg_op = 'UPDATE' and (to_jsonb(old) - 'updated_at') = (to_jsonb(new) - 'updated_at') then return new; end if;
      action_name := 'member_payment_details_updated';
      target_key := new.member_id;
    when 'financial_reviews' then
      target_key := new.event_id;
      related_event := new.event_id;
      if tg_op = 'UPDATE' and new.reopened_at is not null and new.reopened_at is distinct from old.reopened_at then
        action_name := 'financial_review_reopened';
        change_reason := new.reopen_reason;
      elsif new.closed_at is not null and (tg_op = 'INSERT' or new.closed_at is distinct from old.closed_at) then
        action_name := 'financial_review_closed';
      else
        return new;
      end if;
    when 'documents' then
      if old.removed_at is not null or new.removed_at is null then return new; end if;
      action_name := 'document_removed';
  end case;

  insert into public.audit_log(band_id, event_id, action, target_type, target_id, reason, change_summary, actor_id)
  values(new.band_id, related_event, action_name, tg_table_name, target_key, change_reason, details, actor);
  return new;
end;
$$;
revoke all on function private.record_activity() from public, anon, authenticated;

create trigger record_quote_activity after update of status on public.quotes
for each row execute function private.record_activity();
create trigger record_event_activity after insert or update of operational_status, financial_status, agreed_price_cop on public.events
for each row execute function private.record_activity();
create trigger record_reschedule_activity after insert on public.event_reschedules
for each row execute function private.record_activity();
create trigger record_participation_activity after insert or update of member_id, agreed_fee_cop, participation_status on public.event_participations
for each row execute function private.record_activity();
create trigger record_expense_activity after insert or update of actual_amount_cop on public.event_expenses
for each row execute function private.record_activity();
create trigger record_collection_activity after insert on public.collections
for each row execute function private.record_activity();
create trigger record_refund_activity after insert on public.refunds
for each row execute function private.record_activity();
create trigger record_payment_activity after insert on public.payments
for each row execute function private.record_activity();
create trigger record_allocation_activity after insert on public.payment_allocations
for each row execute function private.record_activity();
create trigger record_correction_activity after insert on public.financial_corrections
for each row execute function private.record_activity();
create trigger record_client_activity after update of name, phone, archived_at on public.clients
for each row execute function private.record_activity();
create trigger record_member_activity after update of name, phone, archived_at on public.members
for each row execute function private.record_activity();
create trigger record_member_payment_activity after insert or update on public.member_payment_details
for each row execute function private.record_activity();
create trigger record_document_activity after update of removed_at on public.documents
for each row execute function private.record_activity();
create trigger record_financial_review_activity after insert or update of closed_at, reopened_at on public.financial_reviews
for each row execute function private.record_activity();

commit;
