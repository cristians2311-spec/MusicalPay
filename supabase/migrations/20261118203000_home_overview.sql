begin;

create function public.get_home_overview(requested_band_id bigint, requested_on date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with receipt_totals as (
    select event_id, sum(amount_cop) as received_cop
    from public.collections
    where band_id = requested_band_id
    group by event_id
  ), event_balances as (
    select e.operational_status, greatest(e.agreed_price_cop - coalesce(r.received_cop, 0), 0) as pending_cop
    from public.events e
    left join receipt_totals r on r.event_id = e.id
    where e.band_id = requested_band_id and e.operational_status <> 'cancelled'
  ), collection_summary as (
    select coalesce(sum(pending_cop), 0) as pending_cop,
      count(*) filter (where operational_status = 'performed' and pending_cop > 0) as performed_pending_count,
      coalesce(sum(pending_cop) filter (where operational_status = 'performed'), 0) as performed_pending_cop
    from event_balances
  ), obligation_balances as (
    select o.beneficiary_type, greatest(o.recognized_amount_cop - coalesce(sum(a.amount_cop), 0), 0) as pending_cop
    from public.obligations o
    join public.events e on e.id = o.event_id and e.band_id = o.band_id
    left join public.payment_allocations a on a.obligation_id = o.id and a.band_id = o.band_id
    where o.band_id = requested_band_id and o.recognized_amount_cop > 0 and (
      (o.beneficiary_type = 'member' and o.origin_type = 'participation' and e.operational_status = 'performed') or
      (o.beneficiary_type = 'provider' and o.status in ('pending', 'partial') and e.operational_status <> 'cancelled')
    )
    group by o.id
  ), obligation_summary as (
    select coalesce(sum(pending_cop) filter (where beneficiary_type = 'member'), 0) as member_pending_cop,
      coalesce(sum(pending_cop) filter (where beneficiary_type = 'provider'), 0) as expense_pending_cop
    from obligation_balances
  ), monthly_summary as (
    select count(*) as event_count, coalesce(sum(agreed_price_cop), 0) as contracted_cop
    from public.events
    where band_id = requested_band_id and operational_status = 'performed'
      and event_date >= date_trunc('month', requested_on::timestamp)::date
      and event_date < (date_trunc('month', requested_on::timestamp) + interval '1 month')::date
  ), upcoming_events as (
    select e.id, e.event_date, e.starts_at, e.occasion, e.venue, e.operational_status, e.agreed_price_cop,
      case when c.id is null then null else jsonb_build_object('name', c.name) end as client
    from (
      select id, band_id, client_id, event_date, starts_at, occasion, venue, operational_status, agreed_price_cop
      from public.events
      where band_id = requested_band_id and event_date >= requested_on and operational_status in ('pending', 'confirmed')
      order by event_date, starts_at nulls last, id
      limit 4
    ) e
    left join public.clients c on c.id = e.client_id and c.band_id = e.band_id
  )
  select case when (select private.is_band_owner(requested_band_id)) then jsonb_build_object(
    'upcoming', (select coalesce(jsonb_agg(to_jsonb(e) order by e.event_date, e.starts_at nulls last, e.id), '[]'::jsonb) from upcoming_events e),
    'eventsThisMonth', m.event_count,
    'contractedThisMonthCop', m.contracted_cop,
    'customerPendingCop', c.pending_cop,
    'memberPendingCop', o.member_pending_cop,
    'expensePendingCop', o.expense_pending_cop,
    'performedWithBalanceCount', c.performed_pending_count,
    'performedPendingCop', c.performed_pending_cop
  ) end
  from collection_summary c cross join obligation_summary o cross join monthly_summary m;
$$;

revoke all on function public.get_home_overview(bigint, date) from public, anon;
grant execute on function public.get_home_overview(bigint, date) to authenticated;

commit;
