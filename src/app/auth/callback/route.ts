import type { NextRequest } from "next/server";

import type { OAuthFailureReason } from "@/features/auth/oauth-result";
import { findOwnerProfile } from "@/lib/auth/owner-context";
import { lockCookieOptions, makeSessionLock, sealSessionValue, sessionLockCookie } from "@/lib/auth/session-lock";
import { hasSupabaseConfig } from "@/lib/env";
import { logOperationalFailure } from "@/lib/operational-log";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createRequestAuth, preventSessionCaching, redirectSession } from "@/lib/supabase/session-response";

function oauthFailureResponse(reason: OAuthFailureReason) {
  if (reason !== "cancelled") logOperationalFailure("oauth_callback", reason);
  const query = new URLSearchParams({ error: "oauth", motivo: reason });
  return redirectSession(`/iniciar-sesion?${query}`);
}

export async function GET(request: NextRequest) {
  if (!hasSupabaseConfig()) {
    return preventSessionCaching(redirectSession("/iniciar-sesion?estado=sin-configurar"));
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    const reason = request.nextUrl.searchParams.get("error") === "access_denied" ? "cancelled" : "missing_code";
    return preventSessionCaching(oauthFailureResponse(reason));
  }

  const { client, respond } = createRequestAuth(request, false);
  const { data: { user, session }, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !user) {
    const reason = error?.name === "AuthRetryableFetchError" || (error?.status ?? 0) >= 500
      ? "network"
      : "exchange_failed";
    return respond(oauthFailureResponse(reason));
  }

  const allowedEmail = getAuthorizedOwnerEmail();
  if (!allowedEmail || user.email?.toLowerCase() !== allowedEmail) {
    await client.auth.signOut({ scope: "local" });
    return respond(redirectSession("/acceso-no-autorizado"));
  }

  const { data: owner, error: ownerError } = await findOwnerProfile(client, user.id);
  if (ownerError || !owner) {
    await client.auth.signOut({ scope: "local" });
    const reason = ownerError ? "network" : "owner_profile";
    return respond(oauthFailureResponse(reason));
  }

  const lock = makeSessionLock(session?.access_token, user.id, false);
  const value = lock && sealSessionValue(lock, "session");
  if (!lock || !value) {
    await client.auth.signOut({ scope: "local" });
    return respond(oauthFailureResponse("network"));
  }

  const response = respond(redirectSession("/inicio"));
  response.cookies.set(sessionLockCookie, value, lockCookieOptions(lock));
  return response;
}
