begin;

create index collections_band_received_id_idx on public.collections (band_id, received_on desc, id desc);
create index payments_band_beneficiary_paid_id_idx on public.payments (band_id, beneficiary_type, paid_on desc, id desc);

create function public.get_collection_totals_by_event(requested_band_id bigint)
returns table (event_id bigint, amount_cop bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.event_id, sum(c.amount_cop)::bigint
  from public.collections c
  where c.band_id = requested_band_id
  group by c.event_id;
$$;

create function public.get_member_payment_balances(requested_band_id bigint)
returns table (id bigint, name text, pending_cop bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with obligation_balances as (
    select o.member_id, greatest(o.recognized_amount_cop - coalesce(sum(a.amount_cop), 0), 0) as pending_cop
    from public.obligations o
    join public.events e on e.id = o.event_id and e.band_id = o.band_id
    left join public.payment_allocations a on a.obligation_id = o.id and a.band_id = o.band_id
    where o.band_id = requested_band_id
      and o.beneficiary_type = 'member'
      and o.origin_type = 'participation'
      and e.operational_status = 'performed'
      and o.recognized_amount_cop > 0
    group by o.id
  ), member_balances as (
    select member_id, sum(pending_cop) as pending_cop
    from obligation_balances
    group by member_id
  )
  select m.id, m.name, coalesce(b.pending_cop, 0)::bigint
  from public.members m
  left join member_balances b on b.member_id = m.id
  where m.band_id = requested_band_id;
$$;

revoke all on function public.get_collection_totals_by_event(bigint) from public, anon;
revoke all on function public.get_member_payment_balances(bigint) from public, anon;
grant execute on function public.get_collection_totals_by_event(bigint) to authenticated;
grant execute on function public.get_member_payment_balances(bigint) to authenticated;

commit;
