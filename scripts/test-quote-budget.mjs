import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import process from "node:process";
import { PGlite } from "@electric-sql/pglite";
import { PDFDocument } from "pdf-lib";

const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), nullif(current_setting('test.uid',true),''))::uuid
    $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id bigint generated always as identity primary key,bucket_id text,name text,metadata jsonb, unique (bucket_id,name));
    create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated, service_role;
    grant select, insert, update, delete on storage.objects to authenticated, service_role;
  `);
  for (const file of (await readdir("supabase/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
  }
  await db.exec(`
    insert into auth.users values ('00000000-0000-4000-8000-000000000001','owner@example.com');
    select set_config('test.uid','00000000-0000-4000-8000-000000000001',false);
    insert into public.bands(name) values ('Agrupación prueba'),('Otra agrupación');
    insert into public.app_users(user_id,band_id) values (auth.uid(),1);
    insert into public.clients(band_id,name) values (1,'Cliente prueba');
    insert into public.roles(band_id,name) values (1,'Acordeón'),(1,'Auxiliar'),(2,'Rol ajeno');
    insert into public.members(band_id,name) values (1,'Músico prueba'),(1,'Auxiliar prueba');
    insert into public.member_roles(band_id,member_id,role_id) values (1,1,1),(1,2,2);
    insert into public.expense_categories(band_id,name) values (1,'Sonido');
    insert into public.payment_methods(band_id,name,is_active) values (1,'Transferencia',true),(1,'Método archivado',false),(2,'Método ajeno',true);
    set role authenticated;
  `);
  const option = { name: "Dos integrantes", priceCop: 300000, durationTandas: 1, breakMinutes: 0, requiredAdvanceCop: "", customerConditions: "", lossAcknowledged: false,
    people: [{ label: "Acordeonero", roleIds: [1], memberId: 1, costCop: 130000 }, { label: "Auxiliar", roleIds: [2], costCop: 40000 }], expenses: [{ categoryId: 1, description: "Sonido", amountCop: 100000 }] };
  const payload = { clientId: 1, eventDate: "2026-11-10", startTime: "20:00", venue: "Salón de prueba", address: "", occasion: "Cumpleaños", validityDays: 7, generalConditions: "", internalNotes: "", baseRevisionNumber: 0, options: [option] };
  const save = async (value, id = null) => (await db.query("select public.save_quote_budget($1::bigint,$2::jsonb) as id", [id, JSON.stringify(value)])).rows[0].id;
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage().drawText("Cotizacion de prueba");
  const fileBytes = await pdf.save();
  const fileSha = createHash("sha256").update(fileBytes).digest("hex");
  const ownerId = "00000000-0000-4000-8000-000000000001";
  const asService = async (query, parameters) => {
    await db.exec("set role service_role");
    try {
      return await db.query(query, parameters);
    } finally {
      await db.exec("set role authenticated");
    }
  };
  const prepare = async (id) => {
    const { revision_id } = (await db.query(`select r.id as revision_id from public.quotes q join public.quote_revisions r
      on r.quote_id=q.id and r.revision_number=q.current_revision_number where q.id=$1`, [id])).rows[0];
    const { source } = (await asService("select public.prepare_quote_issue($1,$2,$3) as source", [ownerId, id, revision_id])).rows[0];
    const attempt = randomUUID();
    return { id, revisionId: revision_id, source, attempt, path: `1/cotizaciones/${revision_id}/${fileSha}-${attempt}.pdf` };
  };
  const finish = async ({ id, revisionId, source, attempt }) => (await asService(
    "select public.finish_quote_issue($1,$2,$3,$4,$5,$6,$7) as result",
    [ownerId, id, revisionId, source.sourceSha256, fileSha, fileBytes.length, attempt],
  )).rows[0].result;
  const saveObject = async ({ path: key }) => asService(
    "insert into storage.objects(bucket_id,name,metadata) values ('issued-documents',$1,$2::jsonb)",
    [key, JSON.stringify({ mimetype: "application/pdf", size: fileBytes.length })],
  );
  const issue = async (id) => {
    const prepared = await prepare(id);
    await saveObject(prepared);
    return (await finish(prepared)).quoteNumber;
  };
  const attendanceRoster = async (id) => (await db.query(`select id,member_id,agreed_fee_cop from public.event_participations
    where event_id=$1 and participation_status in ('assigned','confirmed') order by id`, [id])).rows;
  const finalizeEvent = async (id, absentIds = [], expectedRoster = undefined) => {
    const roster = expectedRoster ?? await attendanceRoster(id);
    const presentIds = roster.filter((person) => !absentIds.includes(person.id)).map((person) => person.id);
    const snapshot = Object.fromEntries(roster.map((person) => [person.id, `${person.member_id}:${person.agreed_fee_cop}`]));
    return db.query("select public.finish_event_with_attendance($1,$2::bigint[],$3::bigint[],$4::jsonb)", [id, presentIds, absentIds, snapshot]);
  };
  const quoteId = await save(payload);
  const rows = (await db.query("select * from public.quote_options where revision_id=(select id from public.quote_revisions where quote_id=$1)", [quoteId])).rows;
  assert.equal(rows[0].member_count, 2);
  assert.equal(rows[0].budget_recorded, true);
  assert.equal(rows[0].included_services, "Sonido");
  await assert.rejects(save({ ...payload, options: [{ ...option, priceCop: 200000 }] }), /pérdida/i);
  const lossId = await save({ ...payload, options: [{ ...option, priceCop: 200000, lossAcknowledged: true }] });
  assert.ok(lossId);
  await assert.rejects(save({ ...payload, options: [{ ...option, people: [{ label: "Ajeno", roleIds: [3], costCop: 10 }] }] }), /rol/i);
  const prepared = await prepare(quoteId);
  assert.deepEqual((await prepare(quoteId)).source, prepared.source);
  assert.equal(prepared.source.pdf.options[0].priceCop, 300000);
  assert.ok(!("internalNotes" in prepared.source.pdf));
  assert.ok(!("people" in prepared.source.pdf.options[0]));
  assert.deepEqual((await db.query(`select
    has_function_privilege('authenticated','public.prepare_quote_issue(uuid,bigint,bigint)','execute') as owner_prepare,
    has_function_privilege('authenticated','public.finish_quote_issue(uuid,bigint,bigint,text,text,integer,uuid)','execute') as owner_finish,
    has_function_privilege('service_role','public.finish_quote_issue(uuid,bigint,bigint,text,text,integer,uuid)','execute') as service_finish`
  )).rows[0], { owner_prepare: false, owner_finish: false, service_finish: true });
  await assert.rejects(db.query("select public.issue_quote($1)", [quoteId]), { code: "42501" });
  await assert.rejects(db.query("update public.quote_revisions set issued_at=now() where id=$1", [prepared.revisionId]), { code: "42501" });
  await assert.rejects(finish(prepared), /PDF todavía no está guardado/);
  assert.equal((await db.query("select status from public.quotes where id=$1", [quoteId])).rows[0].status, "draft");
  await saveObject(prepared);
  await db.exec("reset role");
  await db.query("update public.quote_options set name='Propuesta cambiada' where revision_id=$1", [prepared.revisionId]);
  await db.exec("set role authenticated");
  await assert.rejects(finish(prepared), /revisión.*cambió/);
  await db.exec("reset role");
  await db.query("update public.quote_options set name=$2 where revision_id=$1", [prepared.revisionId, option.name]);
  await db.exec("set role authenticated");
  const issued = await finish(prepared);
  const issuedNumber = issued.quoteNumber;
  assert.deepEqual(await finish(prepared), issued);
  assert.deepEqual(await finish({ ...prepared, attempt: randomUUID() }), issued);
  const stored = (await db.query(`select d.storage_path, d.sha256, d.quote_source_sha256, d.created_by from public.quote_revisions r
    join public.documents d on d.id=r.issued_document_id where r.id=$1`, [prepared.revisionId])).rows[0];
  assert.deepEqual(stored, { storage_path: prepared.path, sha256: fileSha, quote_source_sha256: prepared.source.sourceSha256, created_by: ownerId });
  assert.equal((await db.query("delete from storage.objects where name=$1 returning id", [prepared.path])).rows.length, 0);
  assert.equal((await db.query("update storage.objects set metadata='{}' where name=$1 returning id", [prepared.path])).rows.length, 0);
  process.stdout.write("✓ La emisión exige el archivo privado, protege la revisión y admite reintentos.\n");
  await save({ ...payload, baseRevisionNumber: 1, options: [{ ...option, priceCop: 280000 }] }, quoteId);
  const revisions = (await db.query("select id,revision_number,issued_at from public.quote_revisions where quote_id=$1 order by revision_number", [quoteId])).rows;
  assert.equal(revisions.length, 2);
  assert.ok(revisions[0].issued_at);
  assert.equal(revisions[1].issued_at, null);
  assert.equal(await issue(quoteId), issuedNumber);
  await assert.rejects(save({ ...payload, baseRevisionNumber: 1 }, quoteId), /actualiz/i);
  const optionId = (await db.query("select id from public.quote_options where revision_id=$1", [revisions[1].id])).rows[0].id;
  const eventId = (await db.query("select public.accept_quote_option($1,$2,false) as id", [quoteId, optionId])).rows[0].id;
  assert.equal((await db.query("select count(*)::int as n from public.event_expenses where event_id=$1 and estimated_amount_cop=100000 and actual_amount_cop is null", [eventId])).rows[0].n, 1);
  assert.equal((await db.query("select count(*)::int as n from public.obligations")).rows[0].n, 0);
  const people = (await db.query("select id from public.quote_budget_people where option_id=$1 order by id", [optionId])).rows;
  const inherited = (await db.query(`select p.member_id, p.budget_person_id, p.agreed_fee_cop, r.role_id
    from public.event_participations p join public.event_participation_roles r on r.participation_id=p.id
    where p.event_id=$1`, [eventId])).rows;
  assert.deepEqual(inherited, [{ member_id: 1, budget_person_id: people[0].id, agreed_fee_cop: 130000, role_id: 1 }]);
  await assert.rejects(finalizeEvent(eventId), /asignar|integrante/i);
  await db.query("select public.assign_budget_member($1,$2,2,40000)", [eventId, people[1].id]);
  assert.equal((await db.query("select count(*)::int as n from public.obligations")).rows[0].n, 0);
  await finalizeEvent(eventId);
  assert.equal((await db.query("select count(*)::int as n from public.obligations")).rows[0].n, 2);
  await assert.rejects(db.query("select public.assign_budget_member($1,$2,1,140000)", [eventId, people[0].id]), /realizado|cambios/i);
  await assert.rejects(save({ ...payload, baseRevisionNumber: 2 }, quoteId), /aceptada|revis/i);
  process.stdout.write("✓ Presupuesto, pérdida, aislamiento, revisiones, traslado y nómina verificados con RLS real.\n");

  const fullOption = { ...option, people: [option.people[0], { ...option.people[1], memberId: 2 }] };
  const fullQuote = await save({ ...payload, options: [option, fullOption] });
  await issue(fullQuote);
  const fullOptionId = (await db.query("select o.id from public.quote_options o join public.quote_revisions r on r.id=o.revision_id where r.quote_id=$1 and o.option_number=2", [fullQuote])).rows[0].id;
  const fullEvent = (await db.query("select public.accept_quote_option($1,$2,false) as id", [fullQuote, fullOptionId])).rows[0].id;
  await assert.rejects(db.query("select public.finish_event($1)", [fullEvent]), /participaron|asistencia/i);
  await assert.rejects(db.query("select public.finish_event_with_attendance($1,'{}','{}','{}')", [fullEvent]), /asistencia/i);
  const previousRoster = await attendanceRoster(fullEvent);
  const { budget_person_id: budgetPersonId } = (await db.query("select budget_person_id from public.event_participations where event_id=$1 and member_id=1", [fullEvent])).rows[0];
  await db.query("select public.assign_budget_member($1,$2,1,135000)", [fullEvent, budgetPersonId]);
  await assert.rejects(finalizeEvent(fullEvent, [], previousRoster), /nómina actualizada/i);
  await db.query("select public.assign_budget_member($1,$2,1,130000)", [fullEvent, budgetPersonId]);
  await finalizeEvent(fullEvent);
  await finalizeEvent(fullEvent);
  const debts = (await db.query("select member_id,recognized_amount_cop from public.obligations where event_id=$1 order by member_id", [fullEvent])).rows;
  assert.deepEqual(debts, [{ member_id: 1, recognized_amount_cop: 130000 }, { member_id: 2, recognized_amount_cop: 40000 }]);
  const absentQuote = await save({ ...payload, options: [fullOption] });
  await issue(absentQuote);
  const absentOption = (await db.query("select o.id from public.quote_options o join public.quote_revisions r on r.id=o.revision_id where r.quote_id=$1", [absentQuote])).rows[0].id;
  const absentEvent = (await db.query("select public.accept_quote_option($1,$2,false) as id", [absentQuote, absentOption])).rows[0].id;
  const absentPerson = (await db.query("select id from public.event_participations where event_id=$1 and member_id=2", [absentEvent])).rows[0].id;
  await finalizeEvent(absentEvent, [absentPerson]);
  assert.deepEqual((await db.query("select member_id from public.obligations where event_id=$1", [absentEvent])).rows, [{ member_id: 1 }]);
  assert.equal((await db.query("select participation_status from public.event_participations where id=$1", [absentPerson])).rows[0].participation_status, "absent");
  process.stdout.write("✓ La propuesta aceptada trasladó los músicos y sus tarifas. Solo la asistencia confirmada generó obligaciones.\n");

  // Historial preexistente emitido antes de instalar el archivo privado.
  await db.exec("reset role");
  const { rows: validityOptions } = await db.query(`
    with headers as (
      insert into public.quotes(band_id,client_id,quote_number,status,current_revision_number,sent_at)
      values (1,1,990001,'sent',1,statement_timestamp()), (1,1,990002,'sent',1,statement_timestamp())
      returning id, quote_number
    ), revisions as (
      insert into public.quote_revisions(band_id,quote_id,revision_number,event_date,venue,occasion,issued_at,expires_on)
      select 1,id,1,'2026-11-10','Salón de prueba','Presentación',statement_timestamp(),
        (statement_timestamp() at time zone 'America/Bogota')::date - (990002 - quote_number)::integer
      from headers returning id, quote_id
    )
    insert into public.quote_options(band_id,revision_id,option_number,name,price_cop,half_tanda_units)
    select 1,id,1,'Propuesta anterior',250000,2 from revisions returning id, revision_id
  `);
  const validity = (await db.query(`select q.id as quote_id, o.id as option_id
    from public.quotes q join public.quote_revisions r on r.quote_id=q.id
    join public.quote_options o on o.revision_id=r.id where o.id=any($1::bigint[]) order by q.quote_number`,
  [validityOptions.map(({ id }) => id)])).rows;
  await db.exec("set role authenticated");
  const acceptWithoutAdvance = (quote, option) => db.query("select public.accept_quote_option($1,$2,false) as id", [quote, option]);
  await assert.rejects(acceptWithoutAdvance(validity[0].quote_id, validity[0].option_id), /vigencia|venció/i);
  assert.ok((await acceptWithoutAdvance(validity[1].quote_id, validity[1].option_id)).rows[0].id);

  const advanceQuote = await save({ ...payload, options: [{ ...fullOption, priceCop: 500_000, requiredAdvanceCop: 200_000 }] });
  await issue(advanceQuote);
  const { id: advanceOption } = (await db.query("select o.id from public.quote_options o join public.quote_revisions r on r.id=o.revision_id where r.quote_id=$1", [advanceQuote])).rows[0];
  const advanceKey = "00000000-0000-4000-8000-000000000006";
  const acceptWithAdvance = async (amount, methodId) => (await db.query("select public.accept_quote_with_advance($1,$2,$3,$4,'2026-11-13',$5) as id", [advanceQuote, advanceOption, amount, methodId, advanceKey])).rows[0].id;
  await assert.rejects(acceptWithoutAdvance(advanceQuote, advanceOption), /anticipo/i);
  await assert.rejects(db.query("select public.accept_quote_option($1,$2,true)", [advanceQuote, advanceOption]), /anticipo/i);
  await assert.rejects(acceptWithAdvance(199_999, 1), /anticipo/i);
  await assert.rejects(acceptWithAdvance(500_001, 1), /supera.*(valor|saldo)/i);
  await assert.rejects(acceptWithAdvance(200_000, 2), /medio de pago/i);
  await assert.rejects(acceptWithAdvance(200_000, 3), /medio de pago/i);
  assert.equal((await db.query("select status from public.quotes where id=$1", [advanceQuote])).rows[0].status, "sent");
  assert.equal((await db.query("select count(*)::int as n from public.quote_acceptances where quote_id=$1", [advanceQuote])).rows[0].n, 0);
  const withAdvance = await acceptWithAdvance(200_000, 1);
  assert.equal(await acceptWithAdvance(200_000, 1), withAdvance);
  await assert.rejects(acceptWithAdvance(100_000, 1), /aceptada/i);
  const customerBalance = async (id) => (await db.query(`select e.operational_status as status, e.agreed_price_cop::int as total,
    coalesce(sum(c.amount_cop),0)::int as received, (e.agreed_price_cop-coalesce(sum(c.amount_cop),0))::int as pending
    from public.events e left join public.collections c on c.event_id=e.id and c.band_id=e.band_id where e.id=$1 group by e.id`, [id])).rows[0];
  assert.deepEqual(await customerBalance(withAdvance), { status: "confirmed", total: 500_000, received: 200_000, pending: 300_000 });
  const monthlyStatistics = async () => (await db.query("select public.get_monthly_statistics(1,'2026-11-01') as report")).rows[0].report;
  const beforePerformance = await monthlyStatistics();
  await finalizeEvent(withAdvance);
  const afterPerformance = await monthlyStatistics();
  assert.equal(afterPerformance.eventCount, beforePerformance.eventCount + 1);
  assert.equal(afterPerformance.contractedCop, beforePerformance.contractedCop + 500_000);
  assert.deepEqual(await customerBalance(withAdvance), { status: "performed", total: 500_000, received: 200_000, pending: 300_000 });
  const receiptKey = "00000000-0000-4000-8000-000000000003";
  const collect = async (id, amount, key) => (await db.query("select public.register_event_collection($1,$2,1,'2026-11-13','','',$3) as id", [id, amount, key])).rows[0].id;
  await assert.rejects(collect(withAdvance, 300_001, receiptKey), /supera.*saldo/i);
  const receipt = await collect(withAdvance, 300_000, receiptKey);
  assert.equal(await collect(withAdvance, 300_000, receiptKey), receipt);
  await assert.rejects(collect(withAdvance, 299_999, receiptKey), /otra operaci/i);
  await assert.rejects(collect(withAdvance, 1, "00000000-0000-4000-8000-000000000004"), /saldo/i);
  assert.deepEqual(await customerBalance(withAdvance), { status: "performed", total: 500_000, received: 500_000, pending: 0 });
  assert.deepEqual(await monthlyStatistics(), afterPerformance);
  const collectionTotals = async (bandId) => (await db.query("select * from public.get_collection_totals_by_event($1) order by event_id", [bandId])).rows;
  assert.equal((await collectionTotals(1)).find(({ event_id }) => event_id === withAdvance)?.amount_cop, 500_000);
  assert.equal((await db.query("select count(*)::int as n from public.collections where event_id=$1", [withAdvance])).rows[0].n, 2);
  process.stdout.write("✓ Anticipo de $200.000, saldo de $300.000 antes y después de realizar y liquidación sin duplicados.\n");

  const { rows: protectedWrites } = await db.query(`select t.table_name
    from unnest(array['collections','payments','refunds','payment_allocations','quote_acceptances','obligations']) t(table_name)
    where has_table_privilege('authenticated','public.' || t.table_name,'INSERT,UPDATE,DELETE')`);
  assert.deepEqual(protectedWrites, []);
  assert.equal((await db.query("select has_column_privilege('authenticated','public.obligations','status','UPDATE') as can_write")).rows[0].can_write, false);

  const { id: musician } = (await db.query("insert into public.members(band_id,name) values (1,'Luis Pérez') returning id")).rows[0];
  await db.query("insert into public.member_roles(band_id,member_id,role_id) values (1,$1,1)", [musician]);
  const { id: method } = (await db.query("insert into public.payment_methods(band_id,name) values (1,'Efectivo') returning id")).rows[0];
  async function newEvent(date) {
    return (await db.query(`
      insert into public.events(band_id,client_id,event_number,occasion,agreed_price_cop,event_date,half_tanda_units,venue)
      values (1,1,public.next_document_number('event'),'Presentación de prueba',300000,$1,2,'Salón de prueba') returning id
    `, [date])).rows[0].id;
  }
  const addParticipation = (id, role = 1, fee = 0) => db.query("select public.add_event_participation($1,$2,$3,$4,null) as id", [id, musician, role, fee]);
  const registerExpense = (id) => db.query("select public.register_event_expense($1,1,'Sonido','Proveedor',5000,'2026-11-10',null,null) as id", [id]);
  const eventToEdit = await newEvent("2026-11-10");
  await assert.rejects(addParticipation(eventToEdit, 2), /rol/i);
  assert.equal((await db.query("select count(*)::int as n from public.event_participations where event_id=$1", [eventToEdit])).rows[0].n, 0);
  const participationToRemove = (await addParticipation(eventToEdit)).rows[0].id;
  assert.deepEqual((await db.query("select role_id from public.event_participation_roles where participation_id=$1", [participationToRemove])).rows, [{ role_id: 1 }]);
  const expenseToRemove = (await registerExpense(eventToEdit)).rows[0].id;
  const reschedule = (id) => db.query("select public.reschedule_event($1,'2026-11-12',null,'Otro salón',null,'Cambio de agenda')", [id]);
  await reschedule(eventToEdit);
  await reschedule(eventToEdit);
  assert.equal((await db.query("select count(*)::int as n from public.event_reschedules where event_id=$1", [eventToEdit])).rows[0].n, 1);
  await db.exec("reset role");
  await db.query("delete from public.event_expenses where id=$1", [expenseToRemove]);
  await db.query("delete from public.event_participations where id=$1", [participationToRemove]);
  await db.exec("set role authenticated");
  const eventEdits = (await db.query(`select action, target_id, reason, change_summary from public.audit_log
    where event_id=$1 and action in ('event_schedule_changed','event_rescheduled','expense_removed','participation_removed') order by id`, [eventToEdit])).rows;
  assert.deepEqual(eventEdits.map(({ action, target_id }) => [action, target_id]), [
    ["event_schedule_changed", eventToEdit], ["expense_removed", expenseToRemove], ["participation_removed", participationToRemove],
  ]);
  assert.equal(eventEdits[0].change_summary.previous_event_date, "2026-11-10");
  assert.equal(eventEdits[0].change_summary.venue, "Otro salón");
  assert.equal(eventEdits[0].reason, "Cambio de agenda");
  await db.query("select public.cancel_event($1,'Evento cancelado en prueba')", [eventToEdit]);
  await assert.rejects(registerExpense(eventToEdit), /cancelado/i);
  await assert.rejects(addParticipation(eventToEdit), /cambios/i);
  await assert.rejects(reschedule(eventToEdit), /reprogramaci/i);

  const financiallyClosed = await newEvent("2026-11-10");
  const closingReceiptKey = "00000000-0000-4000-8000-000000000008";
  const previousReceipt = await collect(financiallyClosed, 10_000, closingReceiptKey);
  await db.exec("reset role");
  await db.query("update public.events set financial_status='closed' where id=$1", [financiallyClosed]);
  await db.exec("set role authenticated");
  assert.equal(await collect(financiallyClosed, 10_000, closingReceiptKey), previousReceipt);
  await assert.rejects(collect(financiallyClosed, 1, "00000000-0000-4000-8000-000000000009"), /cuentas.*cerradas/i);
  await assert.rejects(registerExpense(financiallyClosed), /cuentas.*cerradas/i);

  async function presentation(date, fee) {
    const id = await newEvent(date);
    await addParticipation(id, 1, fee);
    return id;
  }
  const first = await presentation("2026-11-07", 90_000);
  const second = await presentation("2026-11-08", 80_000);
  const third = await presentation("2026-11-09", 115_000);
  const cancelled = await presentation("2026-11-10", 75_000);
  const beforeRefund = await monthlyStatistics();
  await collect(cancelled, 10_000, "00000000-0000-4000-8000-000000000004");
  await db.query("select public.cancel_event($1,'Prueba de cancelación')", [cancelled]);
  assert.deepEqual(await monthlyStatistics(), beforeRefund);
  await assert.rejects(collect(cancelled, 10_000, "00000000-0000-4000-8000-000000000005"), /evento/i);
  await assert.rejects(finalizeEvent(cancelled), /cancelado/i);
  const ledger = async () => (await db.query(`
    select o.id, o.status, o.recognized_amount_cop::int as generated,
      coalesce(sum(a.amount_cop),0)::int as paid,
      (o.recognized_amount_cop-coalesce(sum(a.amount_cop),0))::int as pending
    from public.obligations o left join public.payment_allocations a on a.obligation_id=o.id
    where o.member_id=$1 group by o.id order by o.recognized_on
  `, [musician])).rows;
  assert.deepEqual(await ledger(), []);
  await finalizeEvent(first);
  await finalizeEvent(first);
  await assert.rejects(addParticipation(first), /cambios/i);
  assert.deepEqual((await ledger()).map(({ pending }) => pending), [90_000]);
  for (const id of [second, third]) await finalizeEvent(id);
  await assert.rejects(db.query("select public.cancel_event($1,'Ya realizado')", [first]), /performed/i);
  const obligations = (await ledger()).map(({ id }) => id);
  const beforePayments = await monthlyStatistics();
  assert.deepEqual(beforePayments.members.find(({ memberId }) => memberId === musician), {
    memberId: musician, name: "Luis Pérez", eventCount: 3, contractedCop: 285_000,
  });

  // Represent a partial payment created before the registration contract existed.
  await db.exec("reset role");
  await db.query(`
    with imported as (
      insert into public.payments(band_id,payment_number,beneficiary_type,member_id,amount_cop,paid_on,payment_method_id,idempotency_key)
      values(1,public.next_document_number('payment'),'member',$1,40000,'2026-11-11',$2,gen_random_uuid()) returning id
    )
    insert into public.payment_allocations(band_id,payment_id,obligation_id,amount_cop)
    select 1,id,$3,40000 from imported
  `, [musician, method, obligations[0]]);
  await db.exec("set role authenticated");
  assert.deepEqual((await ledger()).map(({ status, pending }) => [status, pending]), [["partial", 50_000], ["pending", 80_000], ["pending", 115_000]]);
  const partialKey = "f892150b-9f63-4d83-99bb-d6542be66312";
  const payPartial = async (ids, amount, key) => (await db.query(
    "select public.register_member_payment_amount($1,$2::bigint[],'2026-11-11',$3,'','',$4,$5) as id",
    [musician, ids, method, key, amount],
  )).rows[0].id;
  const selectedObligations = obligations.slice(0, 2);
  const partialPayment = await payPartial(selectedObligations.toReversed(), 90_000, partialKey);
  assert.equal(await payPartial(selectedObligations, 90_000, partialKey), partialPayment);
  const partialAllocations = (await db.query("select amount_cop::int as amount from public.payment_allocations where payment_id=$1 order by id", [partialPayment])).rows;
  assert.deepEqual(partialAllocations.map(({ amount }) => amount), [50_000, 40_000]);
  assert.deepEqual((await ledger()).map(({ pending }) => pending), [0, 40_000, 115_000]);
  const memberBalances = async (bandId) => (await db.query("select * from public.get_member_payment_balances($1) order by id", [bandId])).rows;
  assert.equal((await memberBalances(1)).find(({ id }) => id === musician)?.pending_cop, 155_000);
  assert.deepEqual(await monthlyStatistics(), beforePayments);
  const pay = async (ids) => (await db.query("select public.register_member_payment($1,$2::bigint[],'2026-11-11',$3,'','',gen_random_uuid()) as id", [musician, ids, method])).rows[0].id;
  const grouped = await pay(obligations.slice(1));
  const applied = (await db.query("select amount_cop::int as amount from public.payment_allocations where payment_id=$1 order by obligation_id", [grouped])).rows;
  assert.deepEqual(applied.map(({ amount }) => amount), [40_000, 115_000]);
  assert.equal((await ledger()).reduce((sum, row) => sum + row.pending, 0), 0);
  assert.equal((await memberBalances(1)).find(({ id }) => id === musician)?.pending_cop, 0);
  assert.deepEqual(await monthlyStatistics(), beforePayments);
  assert.equal((await collectionTotals(1)).find(({ event_id }) => event_id === cancelled)?.amount_cop, 10_000);
  await assert.rejects(pay(obligations.slice(2)), /no longer payable/i);
  assert.equal((await db.query("select count(*)::int as n from public.payments where member_id=$1", [musician])).rows[0].n, 3);

  const byEvent = async (id) => (await db.query("select action,reason,change_summary from public.audit_log where event_id=$1 order by id", [id])).rows;
  const advanceActivity = await byEvent(withAdvance);
  assert.equal(advanceActivity.filter(({ action }) => action === "collections_recorded").length, 2);
  assert.equal(advanceActivity.filter(({ action }) => action === "event_performed").length, 1);
  assert.ok((await byEvent(cancelled)).some(({ action, reason }) => action === "event_cancelled" && reason === "Prueba de cancelación"));
  assert.ok((await byEvent(cancelled)).some(({ action }) => action === "refunds_recorded"));
  assert.ok((await byEvent(second)).some(({ action, change_summary }) => action === "payment_allocations_recorded" && change_summary.amount_cop === 40_000));
  const review = (step, confirmed, reason = null) => db.query("select public.update_event_financial_review($1,$2,$3,$4)", [cancelled, step, confirmed, reason]);
  await review("close", true);
  assert.equal((await db.query("select financial_status from public.events where id=$1", [cancelled])).rows[0].financial_status, "closed");
  await review("reopen", false, "Conciliación de prueba");
  assert.equal((await db.query("select financial_status from public.events where id=$1", [cancelled])).rows[0].financial_status, "review");
  assert.ok((await byEvent(cancelled)).some(({ action, reason }) => action === "financial_review_reopened" && reason === "Conciliación de prueba"));
  const decisionQuote = await save(payload);
  const decisionRevision = await prepare(decisionQuote);
  await saveObject(decisionRevision);
  await finish(decisionRevision);
  const decide = (decision) => db.query("select public.record_quote_decision($1,$2,$3)", [decisionQuote, decisionRevision.revisionId, decision]);
  await assert.rejects(decide("expired"), /vigencia/i);
  await decide("rejected");
  await decide("rejected");
  assert.equal((await db.query("select status from public.quotes where id=$1", [decisionQuote])).rows[0].status, "rejected");
  const saveDefault = (name) => db.query("select public.save_default_quote_format($1,$2::jsonb)", [name, JSON.stringify({ people: option.people, expenses: option.expenses })]);
  await saveDefault("Formación primera");
  await saveDefault("Formación habitual");
  assert.deepEqual((await db.query("select name,budget->'people'->0->'memberId' as musician from public.formations where band_id=1 and is_active and is_default")).rows, [{ name: "Formación habitual", musician: 1 }]);
  await db.query("update public.clients set phone='3001234567' where id=1");
  const contact = (await db.query("select change_summary from public.audit_log where action='clients_updated' order by id desc limit 1")).rows[0];
  assert.deepEqual(contact.change_summary, { name_changed: false, phone_changed: true, archive_changed: false });
  await assert.rejects(db.query("insert into public.audit_log(band_id,action,target_type,target_id) values (1,'event_performed','events',1)"), { code: "42501" });
  await assert.rejects(db.query("delete from public.audit_log where event_id=$1", [withAdvance]), { code: "42501" });
  process.stdout.write("✓ Los movimientos auditados son inmutables, evitan duplicados y protegen los datos de contacto.\n");

  await db.exec(`
    reset role;
    insert into auth.users values ('00000000-0000-4000-8000-000000000002','other@example.com');
    insert into public.app_users(user_id,band_id) values ('00000000-0000-4000-8000-000000000002',2);
    select set_config('test.uid','00000000-0000-4000-8000-000000000002',false);
    insert into public.members(band_id,name) values (2,'Músico ajeno');
    with client as (
      insert into public.clients(band_id,name) values (2,'Cliente ajeno') returning id
    ), event as (
      insert into public.events(band_id,client_id,event_number,occasion,agreed_price_cop,event_date,half_tanda_units,venue)
      select 2,id,1,'Evento ajeno',20000,'2026-11-11',2,'Salón ajeno' from client returning id
    )
    insert into public.collections(band_id,event_id,collection_number,amount_cop,received_on,payment_method_id,idempotency_key)
    select 2,id,1,5000,'2026-11-11',(select id from public.payment_methods where band_id=2),gen_random_uuid() from event;
    set role authenticated;
  `);
  assert.deepEqual(await ledger(), []);
  assert.equal(await monthlyStatistics(), null);
  assert.deepEqual(await memberBalances(1), []);
  assert.deepEqual(await collectionTotals(1), []);
  assert.deepEqual((await memberBalances(2)).map(({ name, pending_cop }) => [name, pending_cop]), [["Músico ajeno", 0]]);
  assert.deepEqual((await collectionTotals(2)).map(({ amount_cop }) => amount_cop), [5_000]);
  assert.deepEqual((await db.query(`select
    has_function_privilege('anon','public.get_collection_totals_by_event(bigint)','execute') as collections,
    has_function_privilege('anon','public.get_member_payment_balances(bigint)','execute') as payments`
  )).rows[0], { collections: false, payments: false });
  assert.deepEqual(await byEvent(withAdvance), []);
  assert.equal((await db.query("select id from storage.objects where name=$1", [prepared.path])).rows.length, 0);
  await assert.rejects(asService("select public.prepare_quote_issue($1,$2,$3)", ["00000000-0000-4000-8000-000000000002", prepared.id, prepared.revisionId]), /revisión/i);
  assert.equal((await db.query("select count(*)::int as n from public.payments where member_id=$1", [musician])).rows[0].n, 0);
  await assert.rejects(collect(withAdvance, 1, receiptKey), /evento/i);
  await assert.rejects(acceptWithAdvance(200_000, 1), /propuesta|cotizaci.n/i);
  process.stdout.write("✓ Nómina de tres eventos: cancelación, abono parcial, pago agrupado, liquidación e historial aislado.\n");

  const snapshot = await db.dumpDataDir("gzip");
  const restored = await PGlite.create({ loadDataDir: snapshot });
  try {
    await restored.exec(`
      select set_config('test.uid','00000000-0000-4000-8000-000000000001',false);
      set role authenticated;
    `);
    const recoveredHistory = await restored.query("select action,reason,change_summary from public.audit_log where event_id=$1 order by id", [withAdvance]);
    assert.deepEqual(recoveredHistory.rows, advanceActivity);
    const recoveredDocument = await restored.query("select storage_path, sha256, quote_source_sha256, created_by from public.documents where quote_revision_id=$1", [prepared.revisionId]);
    assert.deepEqual(recoveredDocument.rows, [stored]);
    const recoveredReceipts = await restored.query("select sum(amount_cop)::int as paid from public.collections where event_id=$1", [withAdvance]);
    assert.equal(recoveredReceipts.rows[0].paid, 500_000);
    process.stdout.write("✓ Una copia aislada restauró los cobros, el historial y los vínculos de los PDF dentro de la cuenta autorizada.\n");
  } finally {
    await restored.close();
  }

  await db.exec(`select set_config('test.uid','00000000-0000-4000-8000-000000000001',false)`);
  const volumeEvent = await newEvent("2028-11-01");
  let previousVolume = 0;
  for (const volume of [500, 1000, 5000]) {
    await db.exec("reset role");
    await db.query(`
      insert into public.collections(band_id,event_id,collection_number,amount_cop,received_on,payment_method_id,idempotency_key)
      select 1,$1,700000+i,42,date '2028-11-01'+(i % 5),$2,gen_random_uuid() from generate_series($3::int,$4::int) i
    `, [volumeEvent, method, previousVolume + 1, volume]);
    await db.query(`
      insert into public.payments(band_id,payment_number,beneficiary_type,member_id,amount_cop,paid_on,payment_method_id,idempotency_key)
      select 1,700000+i,'member',$1,42,date '2028-11-01'+(i % 5),$2,gen_random_uuid() from generate_series($3::int,$4::int) i
    `, [musician, method, previousVolume + 1, volume]);
    await db.exec("analyze public.collections; analyze public.payments; set role authenticated");
    assert.equal((await collectionTotals(1)).find(({ event_id }) => event_id === volumeEvent)?.amount_cop, 42 * volume);
    assert.equal((await memberBalances(1)).find(({ id }) => id === musician)?.pending_cop, 0);
    for (const [table, date, condition] of [["collections", "received_on", ""], ["payments", "paid_on", "and beneficiary_type='member'"]]) {
      const ordered = `select id, ${date}::text as day from public.${table} where band_id=1 ${condition}`;
      const order = `order by ${date} desc,id desc`;
      const first = (await db.query(`${ordered} ${order} limit 26`)).rows;
      const boundary = first[24];
      const next = (await db.query(`${ordered} and ${date}<=$1 and (${date}<$1 or (${date}=$1 and id<$2)) ${order} limit 26`, [boundary.day, boundary.id])).rows;
      const back = (await db.query(`${ordered} and ${date}>=$1 and (${date}>$1 or (${date}=$1 and id>$2)) order by ${date},id limit 26`, [next[0].day, next[0].id])).rows;
      const reference = (await db.query(`${ordered} ${order} limit 51`)).rows;
      assert.equal(first.length, 26);
      assert.equal(next.length, 26);
      assert.deepEqual([...first.slice(0, 25), ...next], reference);
      assert.deepEqual(back.toReversed(), first.slice(0, 25));
      if (process.env.MUSICALPAY_FINANCIAL_EXPLAIN === "1") {
        const plan = await db.query(`explain (analyze, buffers, format json) ${ordered} ${order} limit 26`);
        const execution = plan.rows[0]["QUERY PLAN"][0];
        process.stdout.write(`${table} (${volume}): ${JSON.stringify(execution)}\n`);
      }
    }
    previousVolume = volume;
  }
  process.stdout.write("✓ Saldos e historiales de cobros y pagos comprobados con 500, 1.000 y 5.000 movimientos ficticios por historial.\n");
} finally {
  await db.close();
}
