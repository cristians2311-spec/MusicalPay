import { deepStrictEqual } from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

import { PGlite } from "@electric-sql/pglite";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const migrationsDirectory = join(projectRoot, "supabase", "migrations");

const supabaseStubs = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text unique
  );
  create function auth.uid()
  returns uuid
  language sql
  stable
  as $$ select null::uuid $$;
  grant usage on schema auth to authenticated;
  grant execute on function auth.uid() to authenticated;

  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id bigint generated always as identity primary key,
    bucket_id text not null references storage.buckets(id),
    name text not null
  );
  create function storage.foldername(object_name text)
  returns text[]
  language sql
  immutable
  as $$
    select regexp_split_to_array(trim(both '/' from object_name), '/')
  $$;
`;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const database = new PGlite();

try {
  await database.exec(supabaseStubs);

  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((name) => name.endsWith(".sql"))
    .toSorted();

  for (const migrationFile of migrationFiles) {
    const sql = await readFile(join(migrationsDirectory, migrationFile), "utf8");
    try {
      await database.exec(sql);
      process.stdout.write(`✓ ${migrationFile}\n`);
    } catch (error) {
      error.message = `Falló ${migrationFile}: ${error.message}`;
      throw error;
    }
  }

  // Ejecuta el primer flujo transaccional con el mismo rol que usa la aplicación.
  await database.exec(`
    insert into auth.users (id, email)
    values ('00000000-0000-4000-8000-000000000001', 'owner@example.com');
    insert into public.bands (id, name)
    overriding system value
    values (1, 'Cristian Santiago Music');
    insert into public.app_users (user_id, band_id, role)
    values ('00000000-0000-4000-8000-000000000001', 1, 'owner');
    insert into public.clients (id, band_id, name, created_by)
    overriding system value
    values (1, 1, 'Cliente de prueba', '00000000-0000-4000-8000-000000000001');
    create or replace function auth.uid()
    returns uuid
    language sql
    stable
    as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
  `);

  try {
    await database.exec("set role authenticated");
    await database.query(`
      select * from public.create_quote_draft(
        1,
        '2026-10-17'::date,
        '2026-10-18T03:30:00Z'::timestamptz,
        'Casa Campestre',
        'Valledupar',
        'Cumpleaños',
        7::smallint,
        '',
        '',
        '[{"name":"Tradicional","price_cop":1200000,"half_tanda_units":2,"break_minutes":0,"required_advance_cop":300000,"customer_conditions":""},{"name":"Ampliada","price_cop":1700000,"half_tanda_units":3,"break_minutes":15,"required_advance_cop":"","customer_conditions":""}]'::jsonb
      )
    `);
  } finally {
    await database.exec("reset role");
  }

  const draftResult = await database.query(`
    select
      (select count(*)::integer from public.quotes) as quotes,
      (select count(*)::integer from public.quote_revisions) as revisions,
      (select count(*)::integer from public.quote_options) as options
  `);
  assert(
    draftResult.rows[0].quotes === 1 &&
      draftResult.rows[0].revisions === 1 &&
      draftResult.rows[0].options === 2,
    "La creación transaccional de cotizaciones no produjo el borrador completo",
  );

  const ownerId = "00000000-0000-4000-8000-000000000001";
  const ownerEmail = "owner@example.com";
  const firstReservation = "00000000-0000-4000-8000-000000000010";
  const secondReservation = "00000000-0000-4000-8000-000000000011";
  const hashes = ["a", "b", "c", "d", "e"].map((value) => value.repeat(64));
  const replacement = ["1", "2", "3", "4", "5"].map((value) => value.repeat(64));
  const recoveryGrants = await database.query(`
    select
      has_table_privilege('authenticated', 'private.password_recovery_sets', 'select') as browser_read,
      has_function_privilege('anon', 'public.reserve_password_recovery_code(text,text,uuid)', 'execute') as guest_reserve,
      has_function_privilege('authenticated', 'public.replace_password_recovery_codes(text,uuid,text[])', 'execute') as browser_replace
  `);
  assert(Object.values(recoveryGrants.rows[0]).every((allowed) => !allowed), "Los códigos solo admiten acceso desde el servidor");

  try {
    await database.exec("set role service_role");
    async function recoveryQuery(sql, values) {
      const { rows } = await database.query(sql, values);
      return rows[0].result;
    }
    const rotate = (codes) => recoveryQuery("select public.replace_password_recovery_codes($1, $2, $3) as result", [ownerEmail, ownerId, codes]);
    const reserve = (hash, id) => recoveryQuery("select public.reserve_password_recovery_code($1, $2, $3) as result", [ownerEmail, hash, id]);
    const beginChange = (id) => recoveryQuery("select public.begin_password_recovery_change($1, $2) as result", [ownerEmail, id]);
    const finish = (id, consumed) => recoveryQuery("select public.finish_password_recovery_code($1, $2, $3) as result", [ownerEmail, id, consumed]);
    const count = () => recoveryQuery("select public.count_password_recovery_codes($1, $2) as result", [ownerEmail, ownerId]);

    assert(await rotate(hashes) && await count() === 5, "La generación debe guardar cinco huellas");
    for (let index = 0; index < 8; index++) {
      assert(await reserve(null, firstReservation) === null, "Un código inválido debe aumentar los intentos");
    }
    assert(await reserve(hashes[0], firstReservation) === null, "El límite de intentos debe bloquear incluso un código válido temporalmente");
    assert(await rotate(replacement), "La rotación autenticada restablece el límite de intentos");
    assert(await reserve(hashes[0], firstReservation) === null, "Un código rotado debe dejar de funcionar");
    assert(await reserve(replacement[0], firstReservation) === ownerId, "El código vigente debe asociarse con el mismo propietario");
    assert(await reserve(replacement[1], secondReservation) === null, "El juego admite una sola recuperación activa");
    assert(await rotate(hashes) === false, "La rotación no debe afectar una recuperación en curso");
    assert(await finish(secondReservation, true) === false, "Otra reserva no puede consumir el juego");
    assert(await beginChange(secondReservation) === false, "Otra reserva no puede iniciar el cambio");
    assert(await beginChange(firstReservation) && await count() === 0, "El juego se bloquea antes de enviar el cambio a Supabase");
    assert(await finish(firstReservation, false) && await count() === 5, "Un fallo confirmado permite conservar los códigos");
    assert(await reserve(replacement[0], secondReservation) === ownerId, "El propietario puede reintentar tras un fallo confirmado");
    assert(await beginChange(secondReservation), "La operación reintentada puede iniciar el cambio");
    assert(await finish(secondReservation, true) && await count() === 0, "La recuperación consume todo el juego");
    assert(await reserve(replacement[0], firstReservation) === null, "Un código consumido no se puede reutilizar");
    assert(await rotate(hashes) && await reserve(hashes[0], firstReservation) === ownerId, "Un juego nuevo debe habilitar la recuperación");
    await database.query("update private.password_recovery_sets set reserved_until = now() - interval '1 second' where owner_email = $1", [ownerEmail]);
    assert(await beginChange(firstReservation) === false, "Una reserva vencida no puede iniciar el cambio");
    assert(await reserve(hashes[1], secondReservation) === ownerId, "Una reserva vencida sin cambio permite reintentar");
    assert(await beginChange(secondReservation), "La reserva nueva debe poder iniciar el cambio");
    await database.query("update private.password_recovery_sets set reserved_until = now() - interval '1 second' where owner_email = $1", [ownerEmail]);
    assert(await reserve(hashes[0], firstReservation) === null, "Un cambio iniciado conserva el bloqueo aunque caduque la reserva");
    assert(await rotate(replacement), "La regeneración autenticada puede reemplazar un juego bloqueado después de vencer la reserva");
  } finally {
    await database.exec("reset role");
  }

  const publicTables = await database.query(`
    select count(*)::integer as count
    from pg_class relation
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public' and relation.relkind = 'r'
  `);
  assert(publicTables.rows[0].count === 36, "Se esperaban 36 tablas de negocio");

  const tablesWithoutRls = await database.query(`
    select relation.relname as table_name
    from pg_class relation
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relkind = 'r'
      and not relation.relrowsecurity
  `);
  assert(tablesWithoutRls.rows.length === 0, "Todas las tablas públicas deben tener RLS");

  const crossBandForeignKeys = await database.query(`
    select count(*)::integer as count
    from pg_constraint
    where contype = 'f' and conname like '%_band_fkey'
  `);
  assert(
    crossBandForeignKeys.rows[0].count >= 45,
    "Faltan claves foráneas compuestas para conservar el límite de agrupación",
  );

  const immutableTriggers = await database.query(`
    select count(*)::integer as count
    from pg_trigger
    where not tgisinternal and tgname like '%_immutable'
  `);
  assert(immutableTriggers.rows[0].count === 6, "Faltan protecciones de historial financiero");

  const policyCount = await database.query(`
    select count(*)::integer as count from pg_policy
  `);
  assert(policyCount.rows[0].count >= 70, "La cobertura RLS es menor que la esperada");

  const exposedSecurityDefiners = await database.query(`
    select namespace.nspname, procedure.proname
    from pg_proc procedure
    join pg_namespace namespace on namespace.oid = procedure.pronamespace
    join information_schema.routine_privileges privilege
      on privilege.specific_schema = namespace.nspname
      and privilege.routine_name = procedure.proname
    where procedure.prosecdef
      and privilege.grantee in ('PUBLIC', 'anon')
  `);
  assert(
    exposedSecurityDefiners.rows.length === 0,
    "Una función SECURITY DEFINER quedó ejecutable por PUBLIC o anon",
  );

  await database.exec(`
    insert into public.bands (id, name) overriding system value values (2, 'Agrupación de prueba ajena');
    insert into public.events (band_id, client_id, event_number, occasion, agreed_price_cop, operational_status, event_date, half_tanda_units, venue, performed_at)
      values (1, 1, 1, 'Prueba del mes', 850000, 'performed', '2026-10-16', 2, 'Salón', '2026-10-16 20:00-05');
    insert into public.events (band_id, client_id, event_number, occasion, agreed_price_cop, operational_status, event_date, half_tanda_units, venue)
      select 1, 1, 10 + n, 'Próximo de prueba ' || n, case when n = 1 then 900000 else 0 end, 'confirmed', date '2026-10-17' + n, 2, 'Salón'
      from generate_series(1, 6) n;
    insert into public.members (band_id, name) values (1, 'Intérprete de prueba');
    insert into public.event_participations (band_id, event_id, member_id, agreed_fee_cop, participation_status, performed_at)
      values (1, 1, 1, 150000, 'performed', '2026-10-16 20:00-05');
    insert into public.expense_categories (band_id, name) values (1, 'Sonido de prueba');
    insert into public.event_expenses (band_id, event_id, category_id, description, payee_name, estimated_amount_cop)
      values (1, 1, 1, 'Sonido del evento', 'Proveedor de prueba', 80000);
    insert into public.obligations (band_id, event_id, origin_type, participation_id, expense_id, beneficiary_type, member_id, payee_name, recognized_amount_cop, recognized_on, status)
      values (1, 1, 'participation', 1, null, 'member', 1, null, 150000, '2026-10-16', 'partial'),
        (1, 1, 'expense', null, 1, 'provider', null, 'Proveedor de prueba', 80000, '2026-10-16', 'partial');
    insert into public.payment_methods (band_id, name) values (1, 'Método de prueba');
    insert into public.collections (band_id, event_id, collection_number, amount_cop, received_on, payment_method_id, idempotency_key)
      values (1, 1, 1, 100000, '2026-10-16', 1, '00000000-0000-4000-8000-000000000010');
    insert into public.payments (band_id, payment_number, beneficiary_type, member_id, payee_name, amount_cop, paid_on, payment_method_id, idempotency_key)
      values (1, 1, 'member', 1, null, 20000, '2026-10-16', 1, '00000000-0000-4000-8000-000000000011'),
        (1, 2, 'provider', null, 'Proveedor de prueba', 15000, '2026-10-16', 1, '00000000-0000-4000-8000-000000000012');
    insert into public.payment_allocations (band_id, payment_id, obligation_id, amount_cop) values (1, 1, 1, 20000), (1, 2, 2, 15000);
  `);
  try {
    await database.exec("set role authenticated");
    const overview = (await database.query("select public.get_home_overview(1, '2026-10-17') as overview")).rows[0].overview;
    assert(overview.upcoming.length === 4 && overview.upcoming[0].occasion === "Próximo de prueba 1" && overview.upcoming[3].occasion === "Próximo de prueba 4", "Inicio debe devolver sólo los cuatro próximos eventos en orden");
    assert(overview.eventsThisMonth === 1 && overview.contractedThisMonthCop === 850000, "Inicio no sumó correctamente los eventos realizados en el mes");
    assert(overview.customerPendingCop === 1650000 && overview.performedWithBalanceCount === 1 && overview.performedPendingCop === 750000, "Inicio no calculó correctamente el saldo de cobros");
    assert(overview.memberPendingCop === 130000 && overview.expensePendingCop === 65000, "Inicio no descontó los pagos aplicados");
    const access = await database.query("select public.get_home_overview(2, '2026-10-17') as other, has_function_privilege('anon', 'public.get_home_overview(bigint,date)', 'EXECUTE') as anonymous");
    assert(access.rows[0].other === null && !access.rows[0].anonymous, "Inicio debe ser exclusivo del propietario de la agrupación");
    const { report, empty, other, guest } = (await database.query(`select
      public.get_monthly_statistics(1,'2026-10-17') as report,
      public.get_monthly_statistics(1,'2026-11-01') as empty,
      public.get_monthly_statistics(2,'2026-10-01') as other,
      has_function_privilege('anon','public.get_monthly_statistics(bigint,date)','execute') as guest`)).rows[0];
    deepStrictEqual(report, {
      eventCount: overview.eventsThisMonth, contractedCop: overview.contractedThisMonthCop,
      members: [{ memberId: 1, name: "Intérprete de prueba", eventCount: 1, contractedCop: 150_000 }],
    });
    deepStrictEqual(empty, { eventCount: 0, contractedCop: 0, members: [] });
    assert(other === null && !guest, "Estadísticas debe ser exclusiva del propietario de la agrupación");
  } finally {
    await database.exec("reset role");
  }

  process.stdout.write("✓ Inicio devuelve cuatro próximos eventos y saldos agregados del propietario.\n");

  await database.exec(`
    insert into public.roles (band_id, name) values (1, 'Voz de prueba'), (1, 'Auxiliar de prueba');
    insert into public.members (band_id, name) values (1, 'Intérprete con archivo de prueba');
    insert into public.member_roles (band_id, member_id, role_id) values (1, 1, 1), (1, 1, 2), (1, 2, 2);
    insert into public.events (band_id, client_id, event_number, occasion, agreed_price_cop, event_date, half_tanda_units, venue)
      values (1, 1, 100, 'Prueba formación parcial', 300000, '2026-10-30', 2, 'Salón'),
        (1, 1, 101, 'Prueba formación sin sugerencias', 300000, '2026-10-31', 2, 'Salón');
    set role authenticated;
    select public.save_default_quote_format('Formación de prueba', '{"people":[{"memberId":1,"roleIds":[1,2],"costCop":150000},{"memberId":2,"roleIds":[2],"costCop":40000},{"roleIds":[1],"costCop":30000}],"expenses":[]}');
    reset role;
    update public.members set is_active = false, archived_at = now() where id = 2;
    set role authenticated;
  `);
  try {
    const target = (await database.query("select id from public.events where event_number = 100")).rows[0].id;
    const result = (await database.query("select public.apply_default_formation($1) as result", [target])).rows[0].result;
    assert(result.assigned === 1 && result.skipped === 2, "La formación habitual debe conservar músicos elegibles y omitir los demás");
    const participation = await database.query(`
      select p.member_id, p.agreed_fee_cop, count(r.role_id)::int as roles
      from public.event_participations p
      join public.event_participation_roles r on r.participation_id = p.id and r.band_id = p.band_id
      where p.event_id = $1 group by p.id
    `, [target]);
    assert(participation.rows.length === 1 && participation.rows[0].member_id === 1 && participation.rows[0].agreed_fee_cop === 150000 && participation.rows[0].roles === 2, "La formación habitual debe crear un sólo pago para todos los roles del mismo músico");
    const repeated = await database.query("select public.apply_default_formation($1)", [target]).catch((error) => error);
    assert(repeated.code === "23514", "Un segundo intento no debe sobrescribir participaciones existentes");
  } finally {
    await database.exec("reset role");
  }
  await database.exec("update public.members set is_active = false, archived_at = now() where id = 1; set role authenticated");
  try {
    const result = (await database.query("select public.apply_default_formation(id) as result from public.events where event_number = 101")).rows[0].result;
    assert(result.assigned === 0 && result.skipped === 3, "La formación no debe insertar asignaciones si no hay músicos disponibles");
  } finally {
    await database.exec("reset role");
  }
  process.stdout.write("✓ La formación habitual conserva roles y pagos, omite músicos no elegibles y protege asignaciones existentes.\n");

  process.stdout.write(
    `Migraciones válidas: ${publicTables.rows[0].count} tablas, ` +
      `${policyCount.rows[0].count} políticas RLS y ` +
      `${crossBandForeignKeys.rows[0].count} relaciones con límite de agrupación.\n`,
  );
} finally {
  await database.close();
}

