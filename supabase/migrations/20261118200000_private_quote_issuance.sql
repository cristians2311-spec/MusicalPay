begin;

alter table public.quote_revisions add column reserved_quote_number bigint;
alter table public.documents add column sha256 text check (sha256 ~ '^[0-9a-f]{64}$');
alter table public.documents add column quote_source_sha256 text check (quote_source_sha256 ~ '^[0-9a-f]{64}$');

-- Los archivos emitidos se crean una sola vez. Los comprobantes conservan su flujo de retiro.
alter policy private_files_insert_owner on storage.objects
  with check (bucket_id in ('brand-assets', 'proofs') and (select private.storage_object_belongs_to_owner(name)));
alter policy private_files_update_owner on storage.objects
  using (bucket_id in ('brand-assets', 'proofs') and (select private.storage_object_belongs_to_owner(name)))
  with check (bucket_id in ('brand-assets', 'proofs') and (select private.storage_object_belongs_to_owner(name)));
alter policy private_files_delete_owner on storage.objects
  using (bucket_id in ('brand-assets', 'proofs') and (select private.storage_object_belongs_to_owner(name)));

alter policy documents_insert_owner on public.documents
  with check (document_type <> 'issued_quote' and storage_bucket <> 'issued-documents' and quote_source_sha256 is null
    and (select private.is_band_owner(band_id)) and removed_at is null and removed_by is null);
alter policy documents_mark_removed_owner on public.documents
  using (document_type <> 'issued_quote' and (select private.is_band_owner(band_id)) and removed_at is null);

alter policy quote_revisions_insert_owner on public.quote_revisions
  with check ((select private.is_band_owner(band_id)) and issued_at is null and issued_document_id is null and reserved_quote_number is null);
alter policy quote_revisions_update_draft on public.quote_revisions
  with check ((select private.is_band_owner(band_id)) and issued_at is null and issued_document_id is null and reserved_quote_number is null);

-- La creación y edición de borradores pasan por sus RPC. La emisión bloquea
-- la misma cabecera que el guardado, de modo que el origen no cambia al confirmar.
alter function public.create_quote_draft(bigint, date, timestamptz, text, text, text, smallint, text, text, jsonb)
  security definer;
alter function public.save_quote_budget(bigint, jsonb) security definer;
revoke insert, update, delete on public.quote_revisions, public.quote_options,
  public.quote_budget_people, public.quote_budget_person_roles, public.quote_estimated_expenses from authenticated;

create function private.quote_issue_source(requested_actor uuid, requested_quote_id bigint, requested_revision_id bigint)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_band bigint;
  quote_row public.quotes%rowtype;
  revision_row public.quote_revisions%rowtype;
  client_name text;
  client_phone text;
  quote_code bigint;
  proposals jsonb;
  pdf jsonb;
begin
  select band_id into owner_band from public.app_users where user_id = requested_actor and is_active and role = 'owner' for share;
  if owner_band is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  -- La sesión verificada por el servidor sigue siendo el actor de la numeración y de la auditoría.
  perform set_config('request.jwt.claim.sub', requested_actor::text, true);
  perform set_config('request.jwt.claims', (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    || jsonb_build_object('sub', requested_actor))::text, true);

  select * into quote_row from public.quotes where id = requested_quote_id and band_id = owner_band for update;
  select * into revision_row from public.quote_revisions
  where id = requested_revision_id and quote_id = quote_row.id and band_id = owner_band
    and revision_number = quote_row.current_revision_number for update;
  if revision_row.id is null then raise exception 'La revisión cambió; actualiza antes de emitir' using errcode = '22023'; end if;
  if revision_row.issued_document_id is not null and revision_row.issued_at is not null then
    return (select jsonb_build_object('issued', true, 'quoteNumber', quote_row.quote_number, 'storagePath', storage_path)
      from public.documents where id = revision_row.issued_document_id and band_id = owner_band);
  end if;
  if quote_row.status <> 'draft' or revision_row.issued_at is not null then
    raise exception 'Solo se puede emitir un borrador' using errcode = '22023';
  end if;

  perform 1 from public.quote_options where revision_id = revision_row.id and band_id = owner_band order by id for update;
  if not found then raise exception 'Agrega una propuesta' using errcode = '22023'; end if;
  if exists (
    select 1 from public.quote_options o where o.revision_id = revision_row.id and o.band_id = owner_band and o.budget_recorded
      and (not exists (select 1 from public.quote_budget_people p where p.option_id = o.id)
        or (not o.loss_acknowledged and o.price_cop <
          coalesce((select sum(cost_cop) from public.quote_budget_people where option_id = o.id), 0)
          + coalesce((select sum(amount_cop) from public.quote_estimated_expenses where option_id = o.id), 0)))
  ) then raise exception 'Revisa el presupuesto y reconoce la advertencia de pérdida' using errcode = '23514'; end if;

  quote_code := coalesce(quote_row.quote_number, revision_row.reserved_quote_number);
  if quote_code is null then
    quote_code := public.next_document_number('quote');
    update public.quote_revisions set reserved_quote_number = quote_code where id = revision_row.id;
  end if;

  client_name := nullif(revision_row.client_snapshot->>'name', '');
  client_phone := revision_row.client_snapshot->>'phone';
  if client_name is null then
    select name, phone into client_name, client_phone from public.clients
    where id = quote_row.client_id and band_id = owner_band for share;
  end if;
  select jsonb_agg(jsonb_build_object(
    'optionNumber', option_number, 'name', name, 'priceCop', price_cop,
    'halfTandaUnits', half_tanda_units, 'breakMinutes', break_minutes,
    'requiredAdvanceCop', required_advance_cop, 'customerConditions', customer_conditions,
    'memberCount', member_count, 'includedServices', included_services
  ) order by option_number) into proposals from public.quote_options where revision_id = revision_row.id and band_id = owner_band;

  pdf := jsonb_build_object(
    'quoteNumber', quote_code, 'revisionNumber', revision_row.revision_number,
    'clientName', client_name, 'clientPhone', client_phone, 'occasion', revision_row.occasion,
    'eventDate', revision_row.event_date, 'startsAt', revision_row.starts_at,
    'venue', revision_row.venue, 'address', revision_row.address, 'generalConditions', revision_row.general_conditions,
    'expiresOn', (statement_timestamp() at time zone 'America/Bogota')::date + revision_row.validity_days,
    'options', proposals
  );
  return jsonb_build_object(
    'issued', false, 'pdf', pdf, 'sourceSha256', encode(sha256(convert_to(pdf::text, 'UTF8')), 'hex')
  );
end;
$$;
revoke all on function private.quote_issue_source(uuid, bigint, bigint) from public, anon, authenticated, service_role;

create function public.prepare_quote_issue(requested_actor uuid, requested_quote_id bigint, requested_revision_id bigint)
returns jsonb language sql security definer set search_path = '' as $$
  select private.quote_issue_source(requested_actor, requested_quote_id, requested_revision_id);
$$;
revoke all on function public.prepare_quote_issue(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.prepare_quote_issue(uuid, bigint, bigint) to service_role;

create function public.finish_quote_issue(
  requested_actor uuid, requested_quote_id bigint, requested_revision_id bigint, expected_source_sha256 text,
  file_sha256 text, file_size_bytes integer, upload_attempt uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  source jsonb;
  pdf jsonb;
  owner_band bigint;
  quote_code bigint;
  object_path text;
  document_id bigint;
begin
  source := private.quote_issue_source(requested_actor, requested_quote_id, requested_revision_id);
  if (source->>'issued')::boolean then return source; end if;
  if expected_source_sha256 is distinct from source->>'sourceSha256' then
    raise exception 'La revisión o su vigencia cambió; vuelve a emitir' using errcode = '22023';
  end if;
  if file_sha256 is null or file_sha256 !~ '^[0-9a-f]{64}$' or file_size_bytes is null
    or file_size_bytes not between 1 and 10485760 or upload_attempt is null then
    raise exception 'PDF inválido' using errcode = '22023';
  end if;

  pdf := source->'pdf';
  quote_code := (pdf->>'quoteNumber')::bigint;
  select band_id into owner_band from public.quote_revisions where id = requested_revision_id;
  object_path := owner_band || '/cotizaciones/' || requested_revision_id || '/' || file_sha256 || '-' || upload_attempt || '.pdf';
  if not exists (
    select 1 from storage.objects where bucket_id = 'issued-documents' and name = object_path
      and metadata->>'mimetype' = 'application/pdf' and metadata->>'size' = file_size_bytes::text
  ) then raise exception 'El PDF todavía no está guardado' using errcode = '23514'; end if;

  insert into public.documents(band_id, document_type, storage_bucket, storage_path, original_filename, mime_type,
    size_bytes, sha256, quote_source_sha256, quote_revision_id, created_by)
  values (owner_band, 'issued_quote', 'issued-documents', object_path,
    'Cotizacion-COT-' || lpad(quote_code::text, greatest(6, length(quote_code::text)), '0') || '-R' || (pdf->>'revisionNumber') || '.pdf',
    'application/pdf', file_size_bytes, file_sha256, expected_source_sha256, requested_revision_id, requested_actor)
  returning id into document_id;

  update public.quote_revisions set issued_at = statement_timestamp(), expires_on = (pdf->>'expiresOn')::date,
    client_snapshot = jsonb_build_object('name', pdf->'clientName', 'phone', pdf->'clientPhone'),
    issued_document_id = document_id, reserved_quote_number = null
  where id = requested_revision_id and band_id = owner_band;
  update public.quotes set status = 'sent', quote_number = quote_code, sent_at = statement_timestamp()
  where id = requested_quote_id and band_id = owner_band;
  return jsonb_build_object('issued', true, 'quoteNumber', quote_code, 'storagePath', object_path);
end;
$$;
revoke all on function public.finish_quote_issue(uuid, bigint, bigint, text, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.finish_quote_issue(uuid, bigint, bigint, text, text, integer, uuid) to service_role;
revoke execute on function public.issue_quote(bigint) from authenticated;

commit;
