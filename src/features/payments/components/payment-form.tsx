"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";

import { MoneyInput } from "@/components/ui/money-input";
import { createPaymentAction, type PaymentFormState } from "@/features/payments/actions";
import type { PayableAccount } from "@/features/payments/member-accounts";
import { formatCop, formatPaymentDate } from "@/lib/formatting";

type PaymentMethodOption = { id: number; name: string };
const initialState: PaymentFormState = { status: "idle", message: "" };

export function PaymentForm({ accounts, initialMemberId, paymentMethods, today, idempotencyKey }: {
  accounts: PayableAccount[];
  initialMemberId: string;
  paymentMethods: PaymentMethodOption[];
  today: string;
  idempotencyKey: string;
}) {
  const [memberId, setMemberId] = useState(initialMemberId);
  const [selected, setSelected] = useState<number[]>([]);
  const [partialAmount, setPartialAmount] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState(createPaymentAction, initialState);
  const account = accounts.find(({ id }) => String(id) === memberId);
  const memberDebts = account?.debts ?? [];
  const total = memberDebts.filter(({ obligationId }) => selected.includes(obligationId)).reduce((sum, debt) => sum + debt.pendingCop, 0);
  const amount = Number(partialAmount ?? total);
  const canSubmit = total > 0 && Number.isSafeInteger(amount) && amount > 0 && amount <= total;
  function chooseMember(value: string) {
    setMemberId(value);
    setSelected([]);
    setPartialAmount(null);
  }
  return (
    <form aria-busy={pending} action={formAction} className="quote-form" onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(event.currentTarget);
      startTransition(() => formAction(data));
    }}>
      <input name="idempotencyKey" type="hidden" value={idempotencyKey} />
      <section className="form-panel">
        <div className="form-section-heading"><span className="eyebrow">Pago agrupado</span><h2>Registrar pago</h2><p>Selecciona las presentaciones que vas a pagar en una sola operación.</p></div>
        <div className="form-grid form-grid--two">
          <label className="field-group field-group--wide"><span className="field-label">Músico *</span><select className="text-field" name="memberId" onChange={(event) => chooseMember(event.target.value)} required value={account ? memberId : ""}><option value="">Selecciona un músico</option>{accounts.map(({ id, name, pendingCop }) => <option key={id} value={id}>{name} — pendiente {formatCop(pendingCop)}</option>)}</select></label>
          {account ? <p className="payment-current-balance field-group--wide" role="status">Saldo pendiente del músico <strong>{formatCop(account.pendingCop)}</strong></p> : null}
          {account ? <fieldset className="field-group field-group--wide payment-debt-options"><legend className="field-label">Deudas a pagar *</legend>{memberDebts.map((debt) => {
            const checked = selected.includes(debt.obligationId);
            return <label className="checkbox-row" key={debt.obligationId}><input checked={checked} disabled={pending || (!checked && selected.length >= 100)} name="obligationIds" onChange={(event) => setSelected((current) => event.target.checked ? [...current, debt.obligationId] : current.filter((id) => id !== debt.obligationId))} type="checkbox" value={debt.obligationId} /><span><strong>{debt.code} · {debt.title}</strong><small>{formatPaymentDate(debt.date)} · Pendiente {formatCop(debt.pendingCop)}</small></span></label>;
          })}{selected.length >= 100 ? <small className="field-help">Puedes pagar hasta 100 presentaciones por registro.</small> : null}</fieldset> : null}
          {!accounts.length ? <p className="field-help field-group--wide">No hay músicos con pagos pendientes.</p> : null}
          <label className="field-group field-group--wide">
            <span className="field-label">Importe del pago (COP) *</span>
            <MoneyInput className="text-field" disabled={total === 0} min={1} max={total} name="amountCop"
              onValueChange={setPartialAmount} required value={partialAmount ?? (total || "")} />
            <small className="field-help">Saldo seleccionado {formatCop(total)}. Los pagos parciales se aplican primero a los eventos más antiguos.</small>
          </label>
          <label className="field-group"><span className="field-label">Fecha de pago *</span><input className="text-field" defaultValue={today} name="paidOn" required type="date" /></label>
          <label className="field-group"><span className="field-label">Medio de pago *</span><select className="text-field" defaultValue="" name="paymentMethodId" required><option value="">Selecciona un medio</option>{paymentMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></label>
          <label className="field-group"><span className="field-label">Referencia</span><input className="text-field" maxLength={180} name="reference" /></label>
          <label className="field-group"><span className="field-label">Notas</span><input className="text-field" maxLength={1000} name="notes" /></label>
        </div>
      </section>
      {state.message ? <p role="alert" className="action-message action-message--error">{state.message}</p> : null}
      <div className="sticky-form-actions"><Link className="secondary-button" href="/pagos">Cancelar</Link><button className="primary-button" disabled={pending || !canSubmit || !paymentMethods.length} type="submit">{pending ? "Guardando…" : canSubmit ? `Registrar pago de ${formatCop(amount)}` : "Registrar pago"}</button></div>
    </form>
  );
}
