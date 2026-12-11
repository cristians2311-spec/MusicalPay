"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { sessionCookieOptions, sessionLockCookie } from "@/lib/auth/session-lock";
import { logOperationalFailure } from "@/lib/operational-log";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createClient } from "@/lib/supabase/server";
import { createIsolatedAuthClient } from "./isolated-auth-client";
import { readNewPassword } from "./recovery";

export type PasswordChangeState = { status: "idle" | "error"; message: string };

const tooManyAttempts = "Hubo demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
const unavailable = "No se pudo confirmar el cambio. Intenta iniciar sesión con la contraseña nueva si tu sesión se cerró.";

export async function changePasswordAction(_previous: PasswordChangeState, formData: FormData): Promise<PasswordChangeState> {
  const { context } = await findOwnerContext();
  const email = getAuthorizedOwnerEmail();
  if (!context || !email) return { status: "error", message: "Vuelve a iniciar sesión para cambiar tu contraseña." };

  const currentPassword = formData.get("currentPassword");
  if (typeof currentPassword !== "string" || !currentPassword || currentPassword.length > 4096) {
    return { status: "error", message: "Escribe tu contraseña actual." };
  }
  const credentials = readNewPassword(formData);
  if ("error" in credentials) return { status: "error", message: credentials.error };

  // Use a fresh session so Supabase verifies the current password even when its optional policy is disabled.
  const verification = createIsolatedAuthClient(undefined, 8000);
  let hasVerificationSession = false;
  let changed = false;
  try {
    const signIn = await verification.auth.signInWithPassword({ email, password: currentPassword });
    hasVerificationSession = Boolean(signIn.data.session);
    if (signIn.error?.status === 429) return { status: "error", message: tooManyAttempts };
    if (signIn.error?.name === "AuthRetryableFetchError" || (signIn.error?.status ?? 0) >= 500) {
      logOperationalFailure("password_change", "verification_unavailable");
      return { status: "error", message: "No se pudo verificar la contraseña actual. Inténtalo de nuevo." };
    }
    if (signIn.error || !hasVerificationSession || signIn.data.user?.id !== context.userId) {
      return { status: "error", message: "Comprueba tu contraseña actual." };
    }

    const { error } = await verification.auth.updateUser({ current_password: currentPassword, password: credentials.password });
    if (error?.status === 429) return { status: "error", message: tooManyAttempts };
    if (error?.code === "same_password") return { status: "error", message: "Elige una contraseña distinta de la actual." };
    if (error?.code === "weak_password") return { status: "error", message: "Elige una contraseña nueva más segura." };
    if (error) {
      logOperationalFailure("password_change", "update_password");
      return { status: "error", message: unavailable };
    }
    changed = true;
  } catch {
    logOperationalFailure("password_change", "auth_service");
    return { status: "error", message: unavailable };
  } finally {
    if (hasVerificationSession) {
      const { error } = await verification.auth.signOut({ scope: changed ? "global" : "local" }).catch(() => ({ error: true }));
      if (error) logOperationalFailure("password_change", "close_verification_session");
    }
  }

  const browser = await createClient();
  (await cookies()).set(sessionLockCookie, "", { ...sessionCookieOptions, maxAge: 0 });
  const { error } = await browser.auth.signOut({ scope: "local" }).catch(() => ({ error: true }));
  if (error) logOperationalFailure("password_change", "clear_browser_session");
  redirect("/iniciar-sesion?clave=actualizada");
}
