begin;

create function public.register_event_collection(
  requested_event_id bigint,
  requested_amount_cop bigint,
  requested_payment_method_id bigint,
  requested_received_on date,
  requested_reference text,
  requested_notes text,
  requested_idempotency_key uuid
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  owner_band_id bigint;
  target_event public.events%rowtype;
  receipt public.collections%rowtype;
  collected_cop numeric;
  reference_text text := nullif(trim(requested_reference), '');
  notes_text text := nullif(trim(requested_notes), '');
  collection_id bigint;
begin
  select band_id into owner_band_id from public.app_users
  where user_id = (select auth.uid()) and is_active and role = 'owner';
  if owner_band_id is null then raise exception 'No autorizado.' using errcode = '42501'; end if;

  if requested_amount_cop is null or requested_amount_cop not between 1 and 9000000000
    or requested_received_on is null or requested_idempotency_key is null
    or char_length(reference_text) > 180 or char_length(notes_text) > 1000 then
    raise exception 'Revisa el valor y los datos del cobro.' using errcode = '22023';
  end if;

  -- Serialize collection writes with other receipts and cancellations of this event.
  select * into target_event from public.events
  where id = requested_event_id and band_id = owner_band_id for update;
  if not found then raise exception 'El evento no está disponible.' using errcode = 'P0002'; end if;

  select * into receipt from public.collections
  where band_id = owner_band_id and idempotency_key = requested_idempotency_key;
  if found then
    if receipt.event_id = requested_event_id and receipt.amount_cop = requested_amount_cop
      and receipt.payment_method_id = requested_payment_method_id and receipt.received_on = requested_received_on
      and receipt.reference is not distinct from reference_text and receipt.notes is not distinct from notes_text then
      return receipt.id;
    end if;
    raise exception 'Este cobro ya se registró con otros datos. Abre un nuevo formulario para otra operación.' using errcode = '22023';
  end if;

  if target_event.operational_status = 'cancelled' then
    raise exception 'El evento está cancelado.' using errcode = '23514';
  end if;
  perform 1 from public.payment_methods
  where id = requested_payment_method_id and band_id = owner_band_id and is_active for share;
  if not found then raise exception 'El medio de pago no está disponible.' using errcode = '22023'; end if;

  select coalesce(sum(amount_cop), 0) into collected_cop from public.collections
  where event_id = target_event.id and band_id = owner_band_id;
  if requested_amount_cop > target_event.agreed_price_cop - collected_cop then
    raise exception 'El valor recibido supera el saldo pendiente.' using errcode = '23514';
  end if;

  insert into public.collections (
    band_id, event_id, collection_number, amount_cop, received_on, payment_method_id, reference, notes, idempotency_key
  ) values (
    owner_band_id, target_event.id, public.next_document_number('collection'), requested_amount_cop,
    requested_received_on, requested_payment_method_id, reference_text, notes_text, requested_idempotency_key
  ) returning id into collection_id;
  return collection_id;
end;
$$;
revoke all on function public.register_event_collection(bigint, bigint, bigint, date, text, text, uuid) from public, anon;
grant execute on function public.register_event_collection(bigint, bigint, bigint, date, text, text, uuid) to authenticated;

create function public.accept_quote_with_advance(
  requested_quote_id bigint,
  requested_option_id bigint,
  requested_amount_cop bigint,
  requested_payment_method_id bigint,
  requested_received_on date,
  requested_idempotency_key uuid
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  owner_band_id bigint;
  quote_status text;
  event_id bigint;
begin
  select band_id into owner_band_id from public.app_users
  where user_id = (select auth.uid()) and is_active and role = 'owner';
  if owner_band_id is null then raise exception 'No autorizado.' using errcode = '42501'; end if;

  select status into quote_status from public.quotes
  where id = requested_quote_id and band_id = owner_band_id for update;
  if not found then raise exception 'La cotización no está disponible.' using errcode = 'P0002'; end if;

  if quote_status = 'accepted' then
    select e.id into event_id from public.quote_acceptances a
    join public.events e on e.acceptance_id = a.id and e.band_id = a.band_id
    join public.collections c on c.event_id = e.id and c.band_id = e.band_id
    where a.band_id = owner_band_id and a.quote_id = requested_quote_id and a.option_id = requested_option_id
      and c.idempotency_key = requested_idempotency_key and c.amount_cop = requested_amount_cop
      and c.payment_method_id = requested_payment_method_id and c.received_on = requested_received_on;
    if found then return event_id; end if;
    raise exception 'La cotización ya fue aceptada. Abre el evento para registrar otro cobro.' using errcode = '22023';
  end if;

  event_id := public.accept_quote_option(requested_quote_id, requested_option_id, false);
  perform public.register_event_collection(
    event_id, requested_amount_cop, requested_payment_method_id, requested_received_on,
    null, 'Anticipo al aceptar la cotización', requested_idempotency_key
  );
  return event_id;
end;
$$;
revoke all on function public.accept_quote_with_advance(bigint, bigint, bigint, bigint, date, uuid) from public, anon;
grant execute on function public.accept_quote_with_advance(bigint, bigint, bigint, bigint, date, uuid) to authenticated;

commit;
