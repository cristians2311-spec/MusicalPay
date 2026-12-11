create function private.record_quote_decision(p_quote_id bigint, p_revision_id bigint, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  quote_row public.quotes%rowtype;
  quote_expiry date;
begin
  if p_decision is null or p_decision not in ('rejected', 'expired', 'cancelled') then
    raise exception 'Decisión inválida' using errcode = '22023';
  end if;
  select q.* into quote_row from public.quotes q
  where q.id = p_quote_id and private.is_band_owner(q.band_id) for update;
  if not found then raise exception 'Cotización no disponible' using errcode = 'P0002'; end if;
  select expires_on into quote_expiry from public.quote_revisions
  where id = p_revision_id and band_id = quote_row.band_id and quote_id = quote_row.id
    and revision_number = quote_row.current_revision_number and issued_at is not null;
  if not found or quote_row.status not in ('sent', p_decision) then
    raise exception 'La revisión cambió o ya tiene una decisión' using errcode = '23514';
  end if;
  if p_decision = 'expired' and (quote_expiry is null
      or quote_expiry >= (statement_timestamp() at time zone 'America/Bogota')::date) then
    raise exception 'La vigencia todavía no terminó' using errcode = '23514';
  end if;
  if quote_row.status = p_decision then return; end if;

  update public.quotes set status = p_decision,
    rejected_at = case when p_decision = 'rejected' then statement_timestamp() else null end,
    cancelled_at = case when p_decision = 'cancelled' then statement_timestamp() else null end
  where id = quote_row.id;
end;
$$;

create function public.record_quote_decision(p_quote_id bigint, p_revision_id bigint, p_decision text)
returns void language sql security invoker set search_path = '' as $$
  select private.record_quote_decision(p_quote_id, p_revision_id, p_decision);
$$;
revoke all on function private.record_quote_decision(bigint, bigint, text) from public, anon;
revoke all on function public.record_quote_decision(bigint, bigint, text) from public, anon;
grant execute on function private.record_quote_decision(bigint, bigint, text) to authenticated;
grant execute on function public.record_quote_decision(bigint, bigint, text) to authenticated;

create function private.update_event_financial_review(
  p_event_id bigint, p_step text, p_review_confirmed boolean, p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  event_row public.events%rowtype;
  net_collections numeric;
  closing_target bigint;
  actor uuid := (select auth.uid());
begin
  select e.* into event_row from public.events e
  where e.id = p_event_id and private.is_band_owner(e.band_id) for update;
  if not found then raise exception 'Evento no disponible' using errcode = 'P0002'; end if;
  if event_row.operational_status not in ('performed', 'cancelled') then
    raise exception 'Termina o cancela el evento antes de cerrar las cuentas' using errcode = '23514';
  end if;

  if p_step = 'reopen' then
    if event_row.financial_status <> 'closed' or coalesce(char_length(trim(p_reason)), 0) not between 5 and 500 then
      raise exception 'Escribe un motivo de reapertura de 5 a 500 caracteres' using errcode = '22023';
    end if;
    update public.financial_reviews set participants_reviewed = false, expenses_reviewed = false,
      balances_reviewed = false, reopened_at = statement_timestamp(), reopened_by = actor,
      reopen_reason = trim(p_reason)
    where event_id = event_row.id and band_id = event_row.band_id;
    update public.events set financial_status = 'review' where id = event_row.id;
    return;
  end if;

  if p_step is distinct from 'close' or p_review_confirmed is distinct from true then
    raise exception 'Confirma que revisaste participantes, gastos y saldos' using errcode = '22023';
  end if;
  if event_row.financial_status = 'closed' then return; end if;
  closing_target := case when event_row.operational_status = 'cancelled' then 0 else event_row.agreed_price_cop end;
  select coalesce((select sum(c.amount_cop) from public.collections c where c.band_id = event_row.band_id and c.event_id = event_row.id), 0)
    - coalesce((select sum(r.amount_cop) from public.refunds r where r.band_id = event_row.band_id and r.event_id = event_row.id and r.direction = 'customer_out'), 0)
  into net_collections;
  if net_collections <> closing_target or exists (
    select 1 from public.obligations o where o.band_id = event_row.band_id
      and o.event_id = event_row.id
      and (o.status = 'surplus' or (o.recognized_amount_cop > 0 and o.status <> 'paid'))
  ) then
    raise exception 'Hay saldos de cobros, devoluciones u obligaciones por resolver' using errcode = '23514';
  end if;
  if event_row.operational_status = 'performed' and exists (
    select 1 from public.event_expenses e where e.band_id = event_row.band_id
      and e.event_id = event_row.id and e.actual_amount_cop is null
  ) then
    raise exception 'Confirma los gastos estimados antes de cerrar. Registra cero si el gasto no ocurrió' using errcode = '23514';
  end if;
  insert into public.financial_reviews (
    event_id, band_id, participants_reviewed, expenses_reviewed, balances_reviewed, closed_at, closed_by
  ) values (event_row.id, event_row.band_id, true, true, true, statement_timestamp(), actor)
  on conflict (event_id) do update set participants_reviewed = true, expenses_reviewed = true,
    balances_reviewed = true, closed_at = excluded.closed_at, closed_by = excluded.closed_by;
  update public.events set financial_status = 'closed' where id = event_row.id;
end;
$$;

create function public.update_event_financial_review(p_event_id bigint, p_step text, p_review_confirmed boolean, p_reason text)
returns void language sql security invoker set search_path = '' as $$
  select private.update_event_financial_review(p_event_id, p_step, p_review_confirmed, p_reason);
$$;
revoke all on function private.update_event_financial_review(bigint, text, boolean, text) from public, anon;
revoke all on function public.update_event_financial_review(bigint, text, boolean, text) from public, anon;
grant execute on function private.update_event_financial_review(bigint, text, boolean, text) to authenticated;
grant execute on function public.update_event_financial_review(bigint, text, boolean, text) to authenticated;
