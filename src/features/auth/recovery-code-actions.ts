"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

import { findOwnerContext, findOwnerProfile } from "@/lib/auth/owner-context";
import { logOperationalFailure } from "@/lib/operational-log";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createClient } from "@/lib/supabase/server";
import { createIsolatedAuthClient } from "./isolated-auth-client";
import { createRecoveryCodesAdmin, generateRecoveryCodes, hashRecoveryCode } from "./recovery-codes";
import { passwordPolicyMessage, readNewPassword, recoveryEmailSchema } from "./recovery";

export type GenerateRecoveryCodesResult = { codes: string[] } | { error: string };
export type RecoveryState = { status: "idle" | "error"; message: string };

const busyMessage = "Ya se está procesando una recuperación. Inténtalo de nuevo en unos minutos.";
const invalidCode: RecoveryState = {
  status: "error",
  message: "No se pudo verificar el código. Comprueba los datos o inténtalo de nuevo en unos minutos.",
};
const serviceError: RecoveryState = {
  status: "error",
  message: "No se pudo confirmar el cambio. Prueba iniciar sesión con la contraseña nueva. Si conservas otro código vigente, puedes volver a intentarlo.",
};

function logRecoveryCodeEvent(action: "rotated" | "redeemed") {
  console.info(JSON.stringify({ app: "musicalpay", event: "recovery_codes", action }));
}

export async function generateRecoveryCodesAction(form: FormData): Promise<GenerateRecoveryCodesResult> {
  const admin = createRecoveryCodesAdmin();
  const email = getAuthorizedOwnerEmail();
  const { context } = await findOwnerContext();
  if (!context || !admin || !email) return { error: "La generación de códigos no está disponible en este momento." };
  const password = form.get("password");
  if (typeof password !== "string" || !password || password.length > 4096) {
    return { error: "Escribe tu contraseña actual." };
  }

  const client = createIsolatedAuthClient(undefined, 8000);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (data.session) {
    const { error: signOutError } = await client.auth.signOut({ scope: "local" });
    if (signOutError) logOperationalFailure("recovery_codes", "close_verification_session");
  }
  if (error || !data.session || data.user?.id !== context.userId) {
    return { error: "No se pudo verificar tu contraseña. Vuelve a intentarlo." };
  }

  const codes = generateRecoveryCodes();
  const { data: replaced, error: replaceError } = await admin.rpc("replace_password_recovery_codes", {
    p_email: email, p_owner_id: context.userId, p_hashes: codes.map(hashRecoveryCode),
  });
  if (replaceError) {
    logOperationalFailure("recovery_codes", "rotate");
    return { error: "No se pudo confirmar la generación. Vuelve a generar los códigos." };
  }
  if (replaced !== true) return { error: busyMessage };
  logRecoveryCodeEvent("rotated");
  return { codes };
}

export async function recoverWithCodeAction(_state: RecoveryState, form: FormData): Promise<RecoveryState> {
  const credentials = readNewPassword(form);
  if ("error" in credentials) return { status: "error", message: credentials.error };

  const email = recoveryEmailSchema.safeParse(form.get("email"));
  if (!email.success || email.data !== getAuthorizedOwnerEmail()) return invalidCode;
  const admin = createRecoveryCodesAdmin();
  if (!admin) return serviceError;
  const reservation = randomUUID();
  const { data: ownerId, error: reserveError } = await admin.rpc("reserve_password_recovery_code", {
    p_email: email.data, p_hash: hashRecoveryCode(form.get("code")), p_reservation: reservation,
  });
  if (reserveError) {
    logOperationalFailure("recovery_codes", "reserve");
    return serviceError;
  }
  if (typeof ownerId !== "string") return invalidCode;

  let consumed = false;
  const client = createIsolatedAuthClient(undefined, 8000);
  try {
    const { data: recovery, error: linkError } = await admin.auth.admin.generateLink({ type: "recovery", email: email.data });
    if (linkError || recovery.user?.id !== ownerId || !recovery.properties?.hashed_token) return serviceError;
    const { data, error } = await client.auth.verifyOtp({ token_hash: recovery.properties.hashed_token, type: "recovery" });
    if (error || !data.session || !data.user) return serviceError;

    const profile = data.user.id === ownerId && data.user.email?.toLowerCase() === email.data
      ? await findOwnerProfile(client, ownerId)
      : null;
    if (!profile?.data || profile.error) return invalidCode;

    const { data: started, error: startError } = await admin.rpc("begin_password_recovery_change", {
      p_email: email.data, p_reservation: reservation,
    });
    if (startError || started !== true) return serviceError;
    consumed = true;
    const { error: updateError } = await client.auth.updateUser({ password: credentials.password });
    if (updateError) {
      // Keep the codes only if Supabase explicitly rejected the password change.
      consumed = updateError.name === "AuthRetryableFetchError" || !updateError.status || updateError.status >= 500;
      logOperationalFailure("recovery_codes", "update_password");
      return consumed ? serviceError : { status: "error", message: passwordPolicyMessage(updateError) ?? "Supabase rechazó la contraseña. Prueba con otra contraseña nueva." };
    }

    logRecoveryCodeEvent("redeemed");
  } catch {
    logOperationalFailure("recovery_codes", "recover");
    return serviceError;
  } finally {
    const { error: signOutError } = await client.auth.signOut({ scope: consumed ? "global" : "local" });
    if (signOutError) logOperationalFailure("recovery_codes", "revoke_sessions");
    const finishArgs = { p_email: email.data, p_reservation: reservation, p_consumed: consumed };
    const finished = await admin.rpc("finish_password_recovery_code", finishArgs);
    if (finished.error || finished.data !== true) {
      const retry = await admin.rpc("finish_password_recovery_code", finishArgs);
      if (retry.error || retry.data !== true) logOperationalFailure("recovery_codes", "finish");
    }
  }

  const { error: browserSignOutError } = await (await createClient()).auth.signOut({ scope: "local" });
  if (browserSignOutError) logOperationalFailure("recovery_codes", "clear_browser_session");
  redirect("/iniciar-sesion?clave=actualizada");
}
