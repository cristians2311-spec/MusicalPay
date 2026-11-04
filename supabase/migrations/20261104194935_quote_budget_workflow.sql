begin;

alter table public.formations add column budget jsonb check (budget is null or jsonb_typeof(budget) = 'object');
alter table public.quote_options
  add column budget_recorded boolean not null default false,
  add column loss_acknowledged boolean not null default false,
  add column member_count smallint check (member_count between 1 and 40),
  add column included_services text;
alter table public.event_participations add column budget_person_id bigint;
alter table public.event_participations add constraint event_participations_budget_person_band_fkey
  foreign key (budget_person_id, band_id) references public.quote_budget_people(id, band_id) on delete restrict;
create unique index event_participations_event_budget_idx on public.event_participations(event_id,budget_person_id) where budget_person_id is not null;
create index event_participations_budget_person_idx on public.event_participations(budget_person_id) where budget_person_id is not null;

-- Validación compartida por formatos y cotizaciones, siempre dentro del contexto RLS del dueño.
create function private.validate_quote_budget(p_band bigint, p_budget jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare person jsonb; expense jsonb; role_id_text text; total bigint := 0; selected_members bigint[] := '{}'; selected_member bigint;
begin
  if jsonb_typeof(p_budget->'people') is distinct from 'array' or jsonb_typeof(p_budget->'expenses') is distinct from 'array' then
    raise exception 'El presupuesto requiere integrantes y gastos';
  end if;
  if jsonb_array_length(p_budget->'people') not between 1 and 40 or jsonb_array_length(p_budget->'expenses') > 30 then
    raise exception 'Revisa la cantidad de integrantes o gastos';
  end if;
  for person in select value from jsonb_array_elements(p_budget->'people') loop
    if coalesce(person->>'costCop','') !~ '^[0-9]+$' or (person->>'costCop')::numeric > 999999999 then raise exception 'Pago inválido: usa COP enteros'; end if;
    if jsonb_typeof(person->'roleIds') is distinct from 'array' or jsonb_array_length(person->'roleIds') not between 1 and 20 then raise exception 'Selecciona los roles de cada integrante'; end if;
    if (select count(*) <> count(distinct value) from jsonb_array_elements_text(person->'roleIds')) then raise exception 'No repitas roles en una persona'; end if;
    selected_member := nullif(person->>'memberId','')::bigint;
    if selected_member is not null then
      if selected_member = any(selected_members) then raise exception 'Cada persona debe tener un solo pago total'; end if;
      if not exists(select 1 from public.members where id=selected_member and band_id=p_band and is_active and archived_at is null) then raise exception 'Músico no disponible'; end if;
      selected_members := array_append(selected_members,selected_member);
    end if;
    for role_id_text in select value from jsonb_array_elements_text(person->'roleIds') loop
      if not exists(select 1 from public.roles where id=role_id_text::bigint and band_id=p_band and is_active) then raise exception 'Rol no disponible'; end if;
      if selected_member is not null and not exists(select 1 from public.member_roles where member_id=selected_member and role_id=role_id_text::bigint and band_id=p_band) then raise exception 'El músico no cubre todos los roles seleccionados'; end if;
    end loop;
    total := total + (person->>'costCop')::bigint;
  end loop;
  for expense in select value from jsonb_array_elements(p_budget->'expenses') loop
    if coalesce(expense->>'amountCop','') !~ '^[0-9]+$' or (expense->>'amountCop')::numeric > 999999999 then raise exception 'Gasto inválido: usa COP enteros'; end if;
    if char_length(trim(coalesce(expense->>'description',''))) not between 2 and 240 then raise exception 'Describe el gasto'; end if;
    if not exists(select 1 from public.expense_categories where id=(expense->>'categoryId')::bigint and band_id=p_band and is_active) then raise exception 'Categoría no disponible'; end if;
    total := total + (expense->>'amountCop')::bigint;
  end loop;
  return total;
end;
$$;
revoke all on function private.validate_quote_budget(bigint,jsonb) from public, anon;
grant execute on function private.validate_quote_budget(bigint,jsonb) to authenticated;

create function public.save_quote_format(p_name text, p_budget jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare owner_band bigint; result bigint;
begin
  select band_id into owner_band from public.app_users where user_id=(select auth.uid()) and is_active and role='owner';
  if owner_band is null then raise exception 'No autorizado' using errcode='42501'; end if;
  perform private.validate_quote_budget(owner_band,p_budget);
  insert into public.formations(band_id,name,budget) values(owner_band,trim(p_name),p_budget)
  on conflict(band_id,name) do update set budget=excluded.budget,is_active=true returning id into result;
  return result;
end;
$$;
revoke all on function public.save_quote_format(text,jsonb) from public,anon;
grant execute on function public.save_quote_format(text,jsonb) to authenticated;

create function public.save_quote_budget(p_quote_id bigint, p_payload jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare owner_band bigint; quote_row public.quotes%rowtype; new_quote bigint; new_revision bigint; new_option bigint; new_person bigint;
  revision_no smallint := 1; option_json jsonb; person jsonb; expense jsonb; option_no integer := 0; budget_total bigint; role_label text; client_json jsonb; band_json jsonb;
begin
  select band_id into owner_band from public.app_users where user_id=(select auth.uid()) and is_active and role='owner';
  if owner_band is null then raise exception 'No autorizado' using errcode='42501'; end if;
  select jsonb_build_object('name',name,'phone',phone) into client_json from public.clients where id=(p_payload->>'clientId')::bigint and band_id=owner_band and archived_at is null;
  if client_json is null then raise exception 'Cliente no disponible'; end if;
  select jsonb_build_object('name',name,'timezone',timezone,'currency',currency_code) into band_json from public.bands where id=owner_band;
  if jsonb_typeof(p_payload->'options') is distinct from 'array' or jsonb_array_length(p_payload->'options') not between 1 and 5 then raise exception 'Agrega entre una y cinco propuestas'; end if;
  if p_quote_id is null then
    insert into public.quotes(band_id,client_id,current_revision_number) values(owner_band,(p_payload->>'clientId')::bigint,1) returning id into new_quote;
  else
    select * into quote_row from public.quotes where id=p_quote_id and band_id=owner_band for update;
    if quote_row.id is null or quote_row.status not in ('draft','sent','expired','rejected') then raise exception 'No se puede revisar una cotización aceptada o cancelada'; end if;
    if quote_row.current_revision_number <> (p_payload->>'baseRevisionNumber')::smallint then raise exception 'La cotización cambió; actualiza antes de guardar'; end if;
    new_quote := quote_row.id;
    revision_no := quote_row.current_revision_number+1;
    update public.quotes set status='draft',client_id=(p_payload->>'clientId')::bigint,current_revision_number=revision_no where id=new_quote;
  end if;
  insert into public.quote_revisions(band_id,quote_id,revision_number,event_date,starts_at,venue,address,occasion,validity_days,general_conditions,internal_notes,client_snapshot,band_snapshot)
  values(owner_band,new_quote,revision_no,(p_payload->>'eventDate')::date,
    case when coalesce(p_payload->>'startTime','')='' then null else ((p_payload->>'eventDate')||' '||(p_payload->>'startTime'))::timestamp at time zone 'America/Bogota' end,
    trim(p_payload->>'venue'),nullif(trim(p_payload->>'address'),''),trim(p_payload->>'occasion'),(p_payload->>'validityDays')::smallint,
    nullif(trim(p_payload->>'generalConditions'),''),nullif(trim(p_payload->>'internalNotes'),''),client_json,band_json)
  returning id into new_revision;
  for option_json in select value from jsonb_array_elements(p_payload->'options') loop
    budget_total := private.validate_quote_budget(owner_band,option_json);
    if coalesce(option_json->>'priceCop','') !~ '^[0-9]+$' or (option_json->>'priceCop')::numeric>999999999 then raise exception 'Precio inválido'; end if;
    if (option_json->>'priceCop')::bigint < budget_total and not coalesce((option_json->>'lossAcknowledged')::boolean,false) then raise exception 'Reconoce la advertencia de pérdida para continuar'; end if;
    option_no := option_no+1;
    insert into public.quote_options(band_id,revision_id,option_number,name,price_cop,half_tanda_units,break_minutes,required_advance_cop,customer_conditions,budget_recorded,loss_acknowledged,member_count,included_services)
    values(owner_band,new_revision,option_no,trim(option_json->>'name'),(option_json->>'priceCop')::bigint,
      ((option_json->>'durationTandas')::numeric*2)::smallint,(option_json->>'breakMinutes')::integer,nullif(option_json->>'requiredAdvanceCop','')::bigint,
      nullif(trim(option_json->>'customerConditions'),''),true,coalesce((option_json->>'lossAcknowledged')::boolean,false),jsonb_array_length(option_json->'people'),
      (select string_agg(distinct value->>'description',' · ') from jsonb_array_elements(option_json->'expenses')))
    returning id into new_option;
    for person in select value from jsonb_array_elements(option_json->'people') loop
      select string_agg(name,' + ' order by sort_order) into role_label from public.roles where id in(select value::bigint from jsonb_array_elements_text(person->'roleIds')) and band_id=owner_band;
      insert into public.quote_budget_people(band_id,option_id,member_id,label,cost_cop)
      values(owner_band,new_option,nullif(person->>'memberId','')::bigint,coalesce(nullif(trim(person->>'label'),''),role_label),(person->>'costCop')::bigint) returning id into new_person;
      insert into public.quote_budget_person_roles(band_id,budget_person_id,role_id) select owner_band,new_person,value::bigint from jsonb_array_elements_text(person->'roleIds');
    end loop;
    insert into public.quote_estimated_expenses(band_id,option_id,category_id,description,amount_cop)
    select owner_band,new_option,(value->>'categoryId')::bigint,trim(value->>'description'),(value->>'amountCop')::bigint from jsonb_array_elements(option_json->'expenses');
  end loop;
  return new_quote;
end;
$$;
revoke all on function public.save_quote_budget(bigint,jsonb) from public,anon;
grant execute on function public.save_quote_budget(bigint,jsonb) to authenticated;

-- El documento emitido conserva tanto sus importes como los datos del cliente.
create function private.protect_issued_revision() returns trigger language plpgsql set search_path='' as $$
begin
  if old.issued_at is not null then raise exception 'La revisión emitida es inmutable; crea una nueva revisión'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.protect_issued_revision() from public,anon,authenticated;
create trigger quote_revisions_protect_issued before update or delete on public.quote_revisions for each row execute function private.protect_issued_revision();

create or replace function public.issue_quote(requested_quote_id bigint)
returns bigint language plpgsql security definer set search_path='' as $$
declare owner_band bigint; quote_row public.quotes%rowtype; revision_row public.quote_revisions%rowtype; assigned_number bigint;
begin
  select band_id into owner_band from public.app_users where user_id=(select auth.uid()) and is_active and role='owner';
  if owner_band is null then raise exception 'No autorizado' using errcode='42501'; end if;
  select * into quote_row from public.quotes where id=requested_quote_id and band_id=owner_band for update;
  if quote_row.id is null or quote_row.status<>'draft' then raise exception 'Solo se puede emitir un borrador'; end if;
  select * into revision_row from public.quote_revisions where quote_id=quote_row.id and revision_number=quote_row.current_revision_number for update;
  if revision_row.id is null or revision_row.issued_at is not null then raise exception 'Revisión no disponible'; end if;
  if not exists(select 1 from public.quote_options where revision_id=revision_row.id) then raise exception 'Agrega una propuesta'; end if;
  if exists(select 1 from public.quote_options o where o.revision_id=revision_row.id and o.budget_recorded and
    (not exists(select 1 from public.quote_budget_people p where p.option_id=o.id) or
      (not o.loss_acknowledged and o.price_cop < coalesce((select sum(cost_cop) from public.quote_budget_people where option_id=o.id),0)+coalesce((select sum(amount_cop) from public.quote_estimated_expenses where option_id=o.id),0)))) then
    raise exception 'Revisa el presupuesto y reconoce la advertencia de pérdida';
  end if;
  assigned_number := quote_row.quote_number;
  if assigned_number is null then assigned_number := public.next_document_number('quote'); end if;
  update public.quote_revisions set issued_at=statement_timestamp(),expires_on=(statement_timestamp() at time zone 'America/Bogota')::date+validity_days where id=revision_row.id;
  update public.quotes set status='sent',quote_number=assigned_number,sent_at=statement_timestamp() where id=quote_row.id;
  return assigned_number;
end;
$$;
revoke all on function public.issue_quote(bigint) from public,anon;
grant execute on function public.issue_quote(bigint) to authenticated;

create or replace function public.accept_quote_option(requested_quote_id bigint,requested_option_id bigint,requested_advance_waived boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare owner_band bigint; q public.quotes%rowtype; r public.quote_revisions%rowtype; o public.quote_options%rowtype; accepted_id bigint; event_id bigint;
begin
  select band_id into owner_band from public.app_users where user_id=(select auth.uid()) and is_active and role='owner';
  if owner_band is null then raise exception 'No autorizado' using errcode='42501'; end if;
  select * into q from public.quotes where id=requested_quote_id and band_id=owner_band for update;
  if q.id is null or q.status<>'sent' then raise exception 'Emite la cotización antes de aceptarla'; end if;
  select * into r from public.quote_revisions where quote_id=q.id and revision_number=q.current_revision_number;
  select * into o from public.quote_options where id=requested_option_id and revision_id=r.id and band_id=owner_band;
  if o.id is null or r.issued_at is null then raise exception 'Propuesta no disponible'; end if;
  insert into public.quote_acceptances(band_id,quote_id,revision_id,option_id,advance_waived) values(owner_band,q.id,r.id,o.id,requested_advance_waived) returning id into accepted_id;
  insert into public.events(band_id,client_id,acceptance_id,event_number,occasion,agreed_price_cop,operational_status,event_date,starts_at,timezone,half_tanda_units,break_minutes,venue,address,promised_balance_on,internal_notes)
  values(owner_band,q.client_id,accepted_id,public.next_document_number('event'),r.occasion,o.price_cop,'confirmed',r.event_date,r.starts_at,r.timezone,o.half_tanda_units,o.break_minutes,r.venue,r.address,o.promised_balance_on,r.internal_notes) returning id into event_id;
  insert into public.event_expenses(band_id,event_id,category_id,description,payee_name,estimated_amount_cop)
  select owner_band,event_id,category_id,description,'Por definir',amount_cop from public.quote_estimated_expenses where option_id=o.id;
  update public.quotes set status='accepted',accepted_at=statement_timestamp() where id=q.id;
  return event_id;
end;
$$;
revoke all on function public.accept_quote_option(bigint,bigint,boolean) from public,anon;
grant execute on function public.accept_quote_option(bigint,bigint,boolean) to authenticated;

create function public.assign_budget_member(p_event_id bigint,p_budget_person_id bigint,p_member_id bigint,p_fee bigint)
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
    insert into public.audit_log(band_id,event_id,action,target_type,target_id,change_summary)
    values(owner_band,e.id,'participation_updated','event_participations',participation.id,jsonb_build_object('previous_member_id',participation.member_id,'member_id',p_member_id,'previous_fee',participation.agreed_fee_cop,'fee',p_fee));
  end if;
end;
$$;
revoke all on function public.assign_budget_member(bigint,bigint,bigint,bigint) from public,anon;
grant execute on function public.assign_budget_member(bigint,bigint,bigint,bigint) to authenticated;

-- Impide cerrar una nómina incompleta: todo integrante aceptado debe tener una persona asignada.
create function private.check_event_budget_assignment() returns trigger language plpgsql set search_path='' as $$
begin
  if new.operational_status='performed' and old.operational_status<>'performed' and exists(
    select 1 from public.quote_acceptances a join public.quote_budget_people b on b.option_id=a.option_id
    where a.id=new.acceptance_id and not exists(select 1 from public.event_participations p where p.event_id=new.id and p.budget_person_id=b.id and p.participation_status='performed')
  ) then raise exception 'Faltan integrantes por asignar antes de realizar el evento'; end if;
  return new;
end;
$$;
revoke all on function private.check_event_budget_assignment() from public,anon,authenticated;
create trigger events_check_budget_assignment before update on public.events for each row execute function private.check_event_budget_assignment();

commit;
