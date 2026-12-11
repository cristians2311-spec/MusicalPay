"use client";

import { useActionState } from "react";
import { changePasswordAction, type PasswordChangeState } from "@/features/auth/password-change-action";

const initialState: PasswordChangeState = { status: "idle", message: "" };

export function PasswordChangePanel() {
  const [state, submit, pending] = useActionState(changePasswordAction, initialState);

  return (
    <article className="content-card">
      <h2>Cambiar contraseña</h2>
      <form className="login-credentials" action={submit} aria-busy={pending}>
        <div className="field-group">
          <label className="field-label" htmlFor="change-current-password">Contraseña actual</label>
          <input id="change-current-password" className="text-field" name="currentPassword" type="password" autoComplete="current-password" maxLength={4096} required />
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="change-new-password">Nueva contraseña</label>
          <input id="change-new-password" className="text-field" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={72} aria-describedby="change-password-requirements" required />
          <small id="change-password-requirements">Usa al menos 15 caracteres.</small>
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="change-confirm-password">Confirma la nueva contraseña</label>
          <input id="change-confirm-password" className="text-field" name="confirmation" type="password" autoComplete="new-password" minLength={15} maxLength={72} required />
        </div>
        {state.status === "error" && <p className="form-error" role="alert">{state.message}</p>}
        <p>Después del cambio, vuelve a iniciar sesión con tu nueva contraseña.</p>
        <button className="primary-button" type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar contraseña"}
        </button>
      </form>
    </article>
  );
}
