import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { MovementPagination } from "@/components/ui/movement-pagination";
import { getCollectionEvents, getCollectionHistory, getCollectionTotals } from "@/features/collections/data";
import { buildCollectionAccounts, type CollectionAccount } from "@/features/collections/domain";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { formatCop, formatPaymentDate } from "@/lib/formatting";
import { parseMovementCursor, type MovementSearchParams } from "@/lib/movement-history";
import { createClient } from "@/lib/supabase/server";

function CustomerCollections({ account }: { account: CollectionAccount }) {
  return <section className="collection-customer">
    <div className="section-heading">
      <h3>{account.name}</h3>
      {account.pendingCop > 0 ? <strong>{formatCop(account.pendingCop)} pendiente</strong> : <span className="status-chip status-chip--accepted">Al día</span>}
    </div>
    <ul className="payment-statement-list">{account.events.map((event) => <li className="payment-statement-row collection-event" key={event.id}>
      <div className="record-row__body">
        <Link className="text-link" href={`/eventos/${event.id}`} prefetch={false}>{event.code} · {event.occasion}</Link>
        <small>{formatPaymentDate(event.date)} · {event.venue}</small>
        <span className={`status-chip status-chip--${event.performed ? "accepted" : "sent"}`}>{event.performed ? "Realizado" : "Por realizar"}</span>
      </div>
      <dl className="payment-row-amounts">
        <div><dt>Contratado</dt><dd>{formatCop(event.agreedCop)}</dd></div>
        <div><dt>Recibido</dt><dd>{formatCop(event.collectedCop)}</dd></div>
        <div><dt>Saldo</dt><dd>{formatCop(event.pendingCop)}</dd></div>
      </dl>
      {event.pendingCop > 0 ? <Link className="secondary-button" href={`/cobros/nuevo?evento=${event.id}`} prefetch={false} aria-label={`Registrar cobro del evento ${event.code} de ${account.name}`}>Registrar cobro</Link> : null}
    </li>)}</ul>
  </section>;
}

export default async function CollectionsPage({ searchParams }: {
  searchParams: Promise<MovementSearchParams & { creado?: string; historial?: string }>;
}) {
  const query = await searchParams;
  const cursor = parseMovementCursor(query);
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <p>{ownerResult.error}</p>;
  const supabase = await createClient();
  const { bandId } = ownerResult.context;
  const [events, totals, history] = await Promise.all([
    getCollectionEvents(supabase, bandId),
    getCollectionTotals(supabase, bandId),
    getCollectionHistory(supabase, bandId, cursor),
  ]);
  const { pending, settled } = buildCollectionAccounts(events, totals);
  const pendingTotal = pending.reduce((total, account) => total + account.pendingCop, 0);

  return <div className="page-stack">
    <section className="page-heading">
      <div><span className="eyebrow">Ingresos</span><h1>Cobros</h1><p>Consulta lo que te deben por eventos realizados y por realizar.</p></div>
      <Link className="primary-button" href="/cobros/nuevo"><Icon name="coins" size={18} />Registrar cobro</Link>
    </section>
    {query.creado ? <p className="action-message action-message--success" role="status">El cobro quedó registrado.</p> : null}
    <article className="content-card">
      <div className="section-heading"><div><span className="eyebrow">Saldo pendiente · {formatCop(pendingTotal)}</span><h2>Clientes con saldo pendiente</h2></div></div>
      {pending.length ? pending.map((account) => <CustomerCollections key={account.id} account={account} />) : <p>No hay clientes con saldo pendiente.</p>}
    </article>
    <article className="content-card">
      <details className="collection-disclosure"><summary>Clientes al día ({settled.length})</summary>
        {settled.length ? settled.map((account) => <CustomerCollections key={account.id} account={account} />) : <p>Aún no hay clientes con todos sus eventos liquidados.</p>}
      </details>
    </article>
    <article className="content-card" id="historial">
      <details className="collection-disclosure" open={Boolean(cursor) || query.historial === "1"}>
        <summary>Historial de cobros</summary>
        {history.rows.length ? <div className="record-list">{history.rows.map((collection) => {
          const event = collection.event;
          return <article className="record-row" key={collection.id}>
            <div className="record-avatar" aria-hidden="true">#{collection.collection_number}</div>
            <div className="record-row__body">
              <strong>{formatCop(collection.amount_cop)} · {event?.client?.name ?? "Cliente"}</strong>
              <span>{event ? `EV-${String(event.event_number).padStart(4, "0")} · ${event.occasion}${event.operational_status === "cancelled" ? " · Cancelado" : ""}` : "Evento asociado"}</span>
              <small>{formatPaymentDate(collection.received_on)} · {collection.method?.name ?? "Medio de pago"}{collection.reference ? ` · ${collection.reference}` : ""}</small>
            </div>
          </article>;
        })}</div> : <p>{cursor ? "No hay cobros en esta página." : "Aún no hay cobros registrados."}</p>}
        <MovementPagination
          path="/cobros"
          label="Páginas del historial de cobros"
          older={history.older}
          newer={history.newer}
          reset={Boolean(cursor) && history.rows.length === 0}
        />
      </details>
    </article>
  </div>;
}
