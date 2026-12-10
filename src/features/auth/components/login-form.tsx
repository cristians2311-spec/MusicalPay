"use client";

import { useActionState, useState } from "react";
import Link from "next/link";

import { signInWithPasswordAction, type PasswordSignInState } from "@/features/auth/actions";
import { createClient } from "@/lib/supabase/browser";

type LoginFormProps = {
  configured: boolean;
  resume?: boolean;
};

export function LoginForm({ configured, resume = false }: LoginFormProps) {
  const [state, submitPassword, passwordPending] = useActionState<PasswordSignInState, FormData>(signInWithPasswordAction, {
    status: "idle",
    message: "",
  });
  const [email, setEmail] = useState("");
  const [googlePending, setGooglePending] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  async function signInWithGoogle() {
    setGooglePending(true);
    setGoogleError(null);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          scopes: "openid",
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (signInError) {
        throw signInError;
      }
    } catch {
      setGoogleError("No fue posible iniciar sesión con Google. Inténtalo otra vez.");
      setGooglePending(false);
    }
  }

  return (
    <div className="login-actions" aria-busy={googlePending}>
      <form action={submitPassword} className="login-credentials" aria-busy={passwordPending}>
        {resume && <input type="hidden" name="resume" value="1" />}
        <div className="field-group">
          <label className="field-label" htmlFor="login-email">Correo electrónico</label>
          <input
            className="text-field"
            id="login-email"
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="login-password">Contraseña</label>
          <input
            className="text-field"
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            maxLength={4096}
            required
          />
        </div>
        {!resume && <label className="field-label"><input type="checkbox" name="remember" /> Recordar este dispositivo</label>}
        {state.status === "error" ? <p className="form-error" role="alert">{state.message}</p> : null}
        <button
          className="primary-button primary-button--full"
          type="submit"
          aria-busy={passwordPending}
          disabled={!configured || passwordPending || googlePending}
        >
          {passwordPending ? "Ingresando…" : resume ? "Desbloquear con contraseña" : "Entrar"}
        </button>
      </form>
      <Link href="/recuperar-contrasena" className="text-link">Olvidé mi contraseña</Link>
      {!resume && <button
        className="secondary-button secondary-button--full"
        type="button"
        onClick={signInWithGoogle}
        aria-busy={googlePending}
        disabled={!configured || googlePending || passwordPending}
      >
        {googlePending ? "Abriendo Google…" : "Continuar con Google"}
      </button>}
      {configured ? (
        <p className="login-hint">Solo la cuenta autorizada puede entrar.</p>
      ) : (
        <p className="form-message" role="status">
          Completa las variables de Supabase en <code>.env.local</code> para habilitar el acceso.
        </p>
      )}
      {googleError ? <p className="form-error" role="alert">{googleError}</p> : null}
    </div>
  );
}

