import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { StatementDownload } from "@/features/payments/components/statement-download";
import { getOwnedMemberStatement, parseMemberId, statementVersion } from "@/features/payments/member-account-data";
import { debtStateLabels, formatPaymentDate } from "@/features/payments/member-accounts";
import { formatCop } from "@/features/quotes/domain";

export default async function MemberStatementPage({ params }: { params: Promise<{ memberId: string }> }) {
  const memberId = parseMemberId((await params).memberId);
  if (memberId === null) notFound();
  const result = await getOwnedMemberStatement(memberId, { includeClientAndVenue: true });
  if (result.status !== "ok") notFound();
  const { statement } = result;

  return <div className="page-stack">
    <section className="page-heading">
      <div><Link href="/pagos" className="text-link">← Volver a Pagos</Link><span className="eyebrow">Estado de cuenta</span><h1>{statement.name}</h1><p>Consulta el saldo y los pagos de sus presentaciones realizadas.</p></div>
      <div className="payment-statement-actions">
        <StatementDownload memberId={memberId} version={statementVersion(statement)} />
        {statement.pendingCop > 0 ? <Link className="primary-button" href={`/pagos/nuevo?musico=${memberId}`}><Icon name="hand-coins" size={18} />Registrar pago</Link> : null}
      </div>
    </section>

    <article className="content-card">
      <div className="section-heading"><div><span className="eyebrow">Pesos colombianos (COP)</span><h2>Resumen</h2></div></div>
      <dl className="payment-statement-totals">
        <div><dt>Total generado</dt><dd>{formatCop(statement.generatedCop)}</dd></div>
        <div><dt>Total pagado y aplicado</dt><dd>{formatCop(statement.paidCop)}</dd></div>
        <div className="payment-balance"><dt>Saldo pendiente</dt><dd>{formatCop(statement.pendingCop)}</dd></div>
      </dl>
      {statement.pendingCop === 0 ? <p className="field-help">Este músico no tiene saldo pendiente.</p> : null}
    </article>

    <article className="content-card">
      <div className="section-heading"><div><span className="eyebrow">Del más reciente al más antiguo</span><h2>Presentaciones realizadas</h2></div></div>
      {statement.events.length ? <ul className="payment-statement-list">{statement.events.map((event) => (
        <li className="payment-statement-row" key={event.obligationId}>
          <div className="record-row__body"><strong>{event.clientAndVenue ?? event.title}</strong><small>{event.code} · {formatPaymentDate(event.date)}</small>
            <span className={`status-chip status-chip--${event.state === "pending" ? "draft" : event.state === "partial" ? "sent" : "accepted"}`}>{debtStateLabels[event.state]}</span>
          </div>
          <dl className="payment-row-amounts">
            <div><dt>Generado</dt><dd>{formatCop(event.generatedCop)}</dd></div>
            <div><dt>Pagado</dt><dd>{formatCop(event.paidCop)}</dd></div>
            <div><dt>Pendiente</dt><dd>{formatCop(event.pendingCop)}</dd></div>
          </dl>
        </li>
      ))}</ul> : <p>No hay presentaciones con obligaciones reconocidas para este músico.</p>}
    </article>

    <article className="content-card">
      <div className="section-heading"><div><span className="eyebrow">Movimientos</span><h2>Pagos registrados</h2></div></div>
      {statement.payments.length ? <ul className="payment-statement-list">{statement.payments.map((payment) => (
        <li className="payment-statement-row" key={payment.id}>
          <div className="record-row__body"><strong>P-{String(payment.number).padStart(4, "0")} · {formatPaymentDate(payment.date)}</strong>
            <small>{payment.eventCodes.length ? payment.eventCodes.join(", ") : "Sin aplicar a presentaciones"}</small>
          </div>
          <dl className="payment-row-amounts">
            <div><dt>Registrado</dt><dd>{formatCop(payment.amountCop)}</dd></div>
            <div><dt>Aplicado</dt><dd>{formatCop(payment.appliedCop)}</dd></div>
          </dl>
        </li>
      ))}</ul> : <p>No hay pagos registrados.</p>}
    </article>
  </div>;
}
