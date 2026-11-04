import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import process from "node:process";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id bigint generated always as identity primary key,bucket_id text,name text);
    create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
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
    set role authenticated;
  `);
  const option = { name: "Dos integrantes", priceCop: 300000, durationTandas: 1, breakMinutes: 0, requiredAdvanceCop: "", customerConditions: "", lossAcknowledged: false,
    people: [{ label: "Acordeonero", roleIds: [1], costCop: 130000 }, { label: "Auxiliar", roleIds: [2], costCop: 40000 }], expenses: [{ categoryId: 1, description: "Sonido", amountCop: 100000 }] };
  const payload = { clientId: 1, eventDate: "2026-11-10", startTime: "20:00", venue: "Salón de prueba", address: "", occasion: "Cumpleaños", validityDays: 7, generalConditions: "", internalNotes: "", baseRevisionNumber: 0, options: [option] };
  const save = async (value, id = null) => (await db.query("select public.save_quote_budget($1::bigint,$2::jsonb) as id", [id, JSON.stringify(value)])).rows[0].id;
  const quoteId = await save(payload);
  const rows = (await db.query("select * from public.quote_options where revision_id=(select id from public.quote_revisions where quote_id=$1)", [quoteId])).rows;
  assert.equal(rows[0].member_count, 2);
  assert.equal(rows[0].budget_recorded, true);
  assert.equal(rows[0].included_services, "Sonido");
  await assert.rejects(save({ ...payload, options: [{ ...option, priceCop: 200000 }] }), /pérdida/i);
  const lossId = await save({ ...payload, options: [{ ...option, priceCop: 200000, lossAcknowledged: true }] });
  assert.ok(lossId);
  await assert.rejects(save({ ...payload, options: [{ ...option, people: [{ label: "Ajeno", roleIds: [3], costCop: 10 }] }] }), /rol/i);
  const issuedNumber = (await db.query("select public.issue_quote($1) as n", [quoteId])).rows[0].n;
  await save({ ...payload, baseRevisionNumber: 1, options: [{ ...option, priceCop: 280000 }] }, quoteId);
  const revisions = (await db.query("select id,revision_number,issued_at from public.quote_revisions where quote_id=$1 order by revision_number", [quoteId])).rows;
  assert.equal(revisions.length, 2);
  assert.ok(revisions[0].issued_at);
  assert.equal(revisions[1].issued_at, null);
  assert.equal((await db.query("select public.issue_quote($1) as n", [quoteId])).rows[0].n, issuedNumber);
  await assert.rejects(save({ ...payload, baseRevisionNumber: 1 }, quoteId), /actualiz/i);
  const optionId = (await db.query("select id from public.quote_options where revision_id=$1", [revisions[1].id])).rows[0].id;
  const eventId = (await db.query("select public.accept_quote_option($1,$2,false) as id", [quoteId, optionId])).rows[0].id;
  assert.equal((await db.query("select count(*)::int as n from public.event_expenses where event_id=$1 and estimated_amount_cop=100000 and actual_amount_cop is null", [eventId])).rows[0].n, 1);
  assert.equal((await db.query("select count(*)::int as n from public.obligations")).rows[0].n, 0);
  await assert.rejects(db.query("select public.finish_event($1)", [eventId]), /integrante|músico|participant/i);
  const people = (await db.query("select id from public.quote_budget_people where option_id=$1 order by id", [optionId])).rows;
  await db.query("select public.assign_budget_member($1,$2,1,130000)", [eventId, people[0].id]);
  await assert.rejects(db.query("select public.finish_event($1)", [eventId]), /asignar|integrante/i);
  await db.query("select public.assign_budget_member($1,$2,2,40000)", [eventId, people[1].id]);
  assert.equal((await db.query("select count(*)::int as n from public.obligations")).rows[0].n, 0);
  await db.query("select public.finish_event($1)", [eventId]);
  assert.equal((await db.query("select count(*)::int as n from public.obligations")).rows[0].n, 2);
  await assert.rejects(db.query("select public.assign_budget_member($1,$2,1,140000)", [eventId, people[0].id]), /realizado|cambios/i);
  await assert.rejects(save({ ...payload, baseRevisionNumber: 2 }, quoteId), /aceptada|revis/i);
  process.stdout.write("✓ Presupuesto, pérdida, aislamiento, revisiones, traslado y nómina verificados con RLS real.\n");
} finally {
  await db.close();
}
