"use client";

import { useActionState } from "react";
import { MoneyInput } from "@/components/ui/money-input";
import { assignBudgetMemberAction } from "../budget-actions";

export function BudgetMemberForm({ eventId, personId, members, memberId, feeCop }: {
  eventId: number; personId: number; members: { id: number; name: string }[]; memberId?: number; feeCop: number;
}) {
  const [state, action, pending] = useActionState(assignBudgetMemberAction, { message: "", success: false });
  return <form aria-busy={pending} action={action} className="form-grid form-grid--two">
    <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="budgetPersonId" value={personId} />
    <label className="field-group"><span className="field-label">Músico para este puesto</span><select className="text-field" name="memberId" defaultValue={memberId ?? ""} required><option value="">Selecciona un músico</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
    <label className="field-group"><span className="field-label">Pago total acordado (COP)</span><MoneyInput className="text-field" required name="feeCop" defaultValue={feeCop} /></label>
    {state.message ? <p role="status" className={`action-message ${state.success ? "action-message--success" : "action-message--error"}`}>{state.message}</p> : null}
    <div><button className="secondary-button" type="submit" disabled={pending || !members.length}>{pending ? "Guardando…" : memberId ? "Actualizar músico y pago" : "Asignar músico"}</button></div>
  </form>;
}
