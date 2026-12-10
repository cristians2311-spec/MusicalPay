"use client";

import { useActionState } from "react";

import { recoverWithCodeAction, type RecoveryState } from "@/features/auth/recovery-code-actions";

export function RecoveryForm() {
  const [state, submit, pending] = useActionState<RecoveryState, FormData>(
    recoverWithCodeAction,
    { status: "idle", message: "" },
  );

  return (
    <form action={submit} className="login-actions" aria-busy={pending}>
      <div className="field-group">
        <label className="field-label" htmlFor="recovery-email">Correo electrónico</label>
        <input id="recovery-email" className="text-field" name="email" type="email" autoComplete="username" autoCapitalize="none" maxLength={254} required />
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="recovery-code">Código de recuperación</label>
        <input id="recovery-code" className="text-field" name="code" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} required />
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="new-password">Nueva contraseña</label>
        <input id="new-password" className="text-field" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={72} required />
        <small>Usa al menos 15 caracteres.</small>
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="confirm-password">Confirma la contraseña</label>
        <input id="confirm-password" className="text-field" name="confirmation" type="password" autoComplete="new-password" minLength={15} maxLength={72} required />
      </div>
      {state.status === "error" && <p className="form-error" role="alert">{state.message}</p>}
      <button className="primary-button primary-button--full" type="submit" disabled={pending} aria-busy={pending}>
        Guardar contraseña
      </button>
    </form>
  );
}
