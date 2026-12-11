alter table public.payments add column registration_request jsonb;

create function private.register_member_payment_amount(
  requested_member_id bigint,
  requested_obligation_ids bigint[],
  requested_paid_on date,
  requested_payment_method_id bigint,
  requested_reference text,
  requested_notes text,
  requested_idempotency_key uuid,
  requested_amount_cop bigint
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_band_id bigint;
  created_payment_id bigint;
  previous_request jsonb;
  request_data jsonb;
  obligation_count integer;
  matched_ids bigint[];
  pending_amounts bigint[];
  total_pending bigint;
  payment_amount bigint;
  remaining bigint;
  allocated bigint;
begin
  select band_id into owner_band_id from public.app_users
  where user_id = (select auth.uid()) and is_active and role = 'owner';
  if owner_band_id is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  obligation_count := cardinality(requested_obligation_ids);
  if requested_paid_on is null or requested_idempotency_key is null or requested_member_id is null
    or requested_payment_method_id is null
    or obligation_count is null or obligation_count not between 1 and 100
    or obligation_count <> (select count(distinct id) from unnest(requested_obligation_ids) as ids(id))
    or requested_amount_cop not between 1 and 9007199254740991
    or char_length(trim(requested_reference)) > 180 or char_length(trim(requested_notes)) > 1000 then
    raise exception 'Invalid payment data' using errcode = '22023';
  end if;

  request_data := jsonb_build_object(
    'member', requested_member_id,
    'obligations', (select array_agg(id order by id) from unnest(requested_obligation_ids) as ids(id)),
    'amount', requested_amount_cop,
    'date', requested_paid_on,
    'method', requested_payment_method_id,
    'reference', nullif(trim(requested_reference), ''),
    'notes', nullif(trim(requested_notes), '')
  );
  perform pg_advisory_xact_lock(hashtextextended('member-payment:' || owner_band_id || ':' || requested_idempotency_key, 0));
  select id, registration_request into created_payment_id, previous_request
  from public.payments where band_id = owner_band_id and idempotency_key = requested_idempotency_key;
  if found then
    if previous_request is distinct from request_data then
      raise exception 'Payment request has changed' using errcode = '23505';
    end if;
    return created_payment_id;
  end if;

  perform 1 from public.payment_methods
  where band_id = owner_band_id and id = requested_payment_method_id and is_active
  for share;
  if not found then
    raise exception 'Payment method not available' using errcode = '23503';
  end if;

  perform 1 from public.events e
  where e.band_id = owner_band_id and exists (
    select 1 from public.obligations o
    where o.event_id = e.id and o.band_id = e.band_id and o.id = any(requested_obligation_ids)
  ) order by e.id for update;

  perform 1 from public.obligations
  where band_id = owner_band_id and id = any(requested_obligation_ids)
  order by id for update;

  select array_agg(o.id order by e.event_date, o.id),
    array_agg(due.amount order by e.event_date, o.id), sum(due.amount)
  into matched_ids, pending_amounts, total_pending
  from public.obligations o
  join public.events e on e.id = o.event_id and e.band_id = o.band_id
  cross join lateral (
    select o.recognized_amount_cop - coalesce(sum(a.amount_cop)::bigint, 0) as amount
    from public.payment_allocations a where a.obligation_id = o.id
  ) due
  where o.band_id = owner_band_id and o.id = any(requested_obligation_ids)
    and o.beneficiary_type = 'member' and o.member_id = requested_member_id
    and e.financial_status <> 'closed'
    and o.status in ('pending', 'partial') and due.amount > 0;
  payment_amount := coalesce(requested_amount_cop, total_pending);
  if cardinality(matched_ids) is distinct from obligation_count or payment_amount > total_pending then
    raise exception 'Obligations are no longer payable at this amount' using errcode = '23514';
  end if;

  insert into public.payments (
    band_id, payment_number, beneficiary_type, member_id, amount_cop, paid_on,
    payment_method_id, reference, notes, idempotency_key, registration_request
  ) values (
    owner_band_id, public.next_document_number('payment'), 'member', requested_member_id, payment_amount,
    requested_paid_on, requested_payment_method_id, nullif(trim(requested_reference), ''),
    nullif(trim(requested_notes), ''), requested_idempotency_key, request_data
  ) returning id into created_payment_id;

  remaining := payment_amount;
  for allocation_index in 1..obligation_count loop
    exit when remaining = 0;
    allocated := least(remaining, pending_amounts[allocation_index]);
    insert into public.payment_allocations (band_id, payment_id, obligation_id, amount_cop)
    values (owner_band_id, created_payment_id, matched_ids[allocation_index], allocated);
    remaining := remaining - allocated;
  end loop;
  return created_payment_id;
end;
$$;

revoke execute on function private.register_member_payment_amount(bigint, bigint[], date, bigint, text, text, uuid, bigint) from public, anon;
grant execute on function private.register_member_payment_amount(bigint, bigint[], date, bigint, text, text, uuid, bigint) to authenticated;

create function public.register_member_payment_amount(
  requested_member_id bigint, requested_obligation_ids bigint[], requested_paid_on date,
  requested_payment_method_id bigint, requested_reference text, requested_notes text,
  requested_idempotency_key uuid, requested_amount_cop bigint
)
returns bigint language sql security invoker set search_path = ''
as $$
  select private.register_member_payment_amount(
    requested_member_id, requested_obligation_ids, requested_paid_on,
    requested_payment_method_id, requested_reference, requested_notes, requested_idempotency_key, requested_amount_cop
  );
$$;

revoke execute on function public.register_member_payment_amount(bigint, bigint[], date, bigint, text, text, uuid, bigint) from public, anon;
grant execute on function public.register_member_payment_amount(bigint, bigint[], date, bigint, text, text, uuid, bigint) to authenticated;

create or replace function public.register_member_payment(
  requested_member_id bigint, requested_obligation_ids bigint[], requested_paid_on date,
  requested_payment_method_id bigint, requested_reference text, requested_notes text,
  requested_idempotency_key uuid
)
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select private.register_member_payment_amount(
    requested_member_id, requested_obligation_ids, requested_paid_on,
    requested_payment_method_id, requested_reference, requested_notes, requested_idempotency_key, null
  );
$$;
