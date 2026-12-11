begin;

create function public.get_monthly_statistics(requested_band_id bigint, requested_month date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with monthly_events as (
    select id, band_id, agreed_price_cop
    from public.events
    where band_id = requested_band_id
      and operational_status = 'performed'
      and event_date >= date_trunc('month', requested_month::timestamp)::date
      and event_date < (date_trunc('month', requested_month::timestamp) + interval '1 month')::date
  ), member_totals as (
    select p.member_id, count(*) as event_count, sum(p.agreed_fee_cop) as contracted_cop
    from monthly_events e
    join public.event_participations p on p.event_id = e.id and p.band_id = e.band_id
    where p.participation_status = 'performed'
    group by p.member_id
  ), event_totals as (
    select count(*) as event_count, coalesce(sum(agreed_price_cop), 0) as contracted_cop
    from monthly_events
  )
  select jsonb_build_object(
    'eventCount', e.event_count,
    'contractedCop', e.contracted_cop,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'memberId', p.member_id,
        'name', coalesce(m.name, 'Músico'),
        'eventCount', p.event_count,
        'contractedCop', p.contracted_cop
      ) order by p.member_id), '[]'::jsonb)
      from member_totals p
      left join public.members m on m.id = p.member_id and m.band_id = requested_band_id
    )
  )
  from event_totals e
  where (select private.is_band_owner(requested_band_id));
$$;

revoke all on function public.get_monthly_statistics(bigint, date) from public, anon;
grant execute on function public.get_monthly_statistics(bigint, date) to authenticated;

commit;
