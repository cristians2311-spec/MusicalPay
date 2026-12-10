import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { MovementPagination } from "@/components/ui/movement-pagination";
import { getMemberPaymentBalances, getMemberPaymentHistory } from "@/features/payments/member-account-data";
import { formatPaymentDate } from "@/features/payments/member-accounts";
import { formatCop } from "@/features/quotes/domain";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { parseMovementCursor, type MovementSearchParams } from "@/lib/movement-history";
import { createClient } from "@/lib/supabase/server";

export default async function PaymentsPage({ searchParams }: {
  searchParams: Promise<MovementSearchParams & { creado?: string }>;
}) {
  const query = await searchParams;
  const cursor = parseMovementCursor(query);
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <p>{ownerResult.error}</p>;
  const supabase = await createClient();
  const [accounts, history] = await Promise.all([
    getMemberPaymentBalances(supabase, ownerResult.context.bandId),
    getMemberPaymentHistory(supabase, ownerResult.context.bandId, cursor),
  ]);
  const memberNames = new Map(accounts.map(({ id, name }) => [id, name]));
  const pending = accounts.filter(({ pendingCop }) => pendingCop > 0);
  const settled = accounts.filter(({ pendingCop }) => pendingCop === 0);
  const totalPending = pending.reduce((sum, { pendingCop }) => sum + pendingCop, 0);

  const accountLink = ({ id, name, pendingCop }: (typeof accounts)[number]) => (
    <Link className="record-row payment-account-link" href={`/pagos/${id}`} key={id} prefetch={false}>
      <span className="record-avatar"><Icon name="users" size={18} /></span>
      <span className="record-row__body"><strong>{name}</strong><span>{pendingCop > 0 ? `${formatCop(pendingCop)} por pagar` : "Sin saldo pendiente"}</span></span>
      <Icon name="arrow-right" size={17} />
    </Link>
  );
  return (
    <div className="page-stack">
      <section className="page-heading"><div><span className="eyebrow">Egresos</span><h1>Pagos</h1><p>Agrupa lo que debes a cada músico y registra un solo pago total.</p></div><Link className="primary-button" href="/pagos/nuevo"><Icon name="hand-coins" size={18} />Registrar pago</Link></section>
      {query.creado ? <p className="action-message action-message--success">El pago quedó registrado y aplicado a las presentaciones.</p> : null}
      <article className="content-card">
        <div className="section-heading"><div><span className="eyebrow">Pendiente</span><h2>{formatCop(totalPending)}</h2></div></div>
        {pending.length ? <div className="record-list">{pending.map(accountLink)}</div> : <p>No hay pagos pendientes.</p>}
        {settled.length ? <details className="payment-settled"><summary>Músicos sin saldo pendiente ({settled.length})</summary><div className="record-list">{settled.map(accountLink)}</div></details> : null}
      </article>
      <article className="content-card" id="historial">
        <div className="section-heading"><h2>Historial de pagos</h2></div>
        {history.rows.length ? (
          <div className="record-list">
            {history.rows.map((payment) => (
              <article className="record-row" key={payment.id}>
                <div className="record-avatar">#{payment.payment_number}</div>
                <div className="record-row__body">
                  <strong>{memberNames.get(Number(payment.member_id)) ?? "Músico"} · {formatCop(payment.amount_cop)}</strong>
                  <span>{formatPaymentDate(payment.paid_on)}</span>
                  <small>{payment.reference || "Sin referencia"}</small>
                </div>
              </article>
            ))}
          </div>
        ) : cursor ? <p>No hay pagos en esta página.</p> : (
          <div className="empty-state">
            <span className="empty-state__icon"><Icon name="hand-coins" size={24} /></span>
            <h3>Aún no hay pagos</h3>
            <p>Al realizar eventos aparecerán aquí las deudas con músicos.</p>
          </div>
        )}
        <MovementPagination
          path="/pagos"
          label="Páginas del historial de pagos"
          older={history.older}
          newer={history.newer}
          reset={Boolean(cursor) && history.rows.length === 0}
        />
      </article>
    </div>
  );
}

