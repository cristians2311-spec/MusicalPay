import { NextResponse, type NextRequest } from "next/server";
import { recoveryPath } from "@/features/auth/recovery";

import { hasSupabaseConfig } from "@/lib/env";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createRequestAuth, preventSessionCaching } from "@/lib/supabase/session-response";
import { lockPath, readSessionLock, sessionId, sessionLockCookie, sessionLockStatus } from "@/lib/auth/session-lock";

// Each of these pages verifies the user with getUser() and checks the active
// owner profile through findOwnerContext() before reading private data.
const ownerPageRead = /^\/(?:inicio|cotizaciones|cobros|pagos|eventos(?:\/\d+)?)$/;

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/auth/callback" || pathname === "/acceso-no-autorizado" || pathname === recoveryPath) {
    return preventSessionCaching(NextResponse.next());
  }

  const isLogin = pathname === "/iniciar-sesion";
  if (!hasSupabaseConfig()) {
    const response = isLogin
      ? NextResponse.next()
      : NextResponse.redirect(new URL("/iniciar-sesion?estado=sin-configurar", request.url));
    return preventSessionCaching(response);
  }

  const { client, respond } = createRequestAuth(request);
  const gate = readSessionLock(request.cookies.get(sessionLockCookie)?.value);
  const ownerEmail = getAuthorizedOwnerEmail();
  if (request.method === "GET" && ownerPageRead.test(pathname) && ownerEmail && gate &&
    sessionLockStatus(gate, gate.sid, gate.userId) === "active") {
    const { data, error } = await client.auth.getClaims();
    const claims = data?.claims;
    if (!error && claims && claims.email?.toLowerCase() === ownerEmail &&
      sessionLockStatus(gate, claims.session_id, claims.sub) === "active") {
      return respond(NextResponse.next({ request }));
    }
  }

  const { data: { user }, error } = await client.auth.getUser();
  const authorized = !error && user?.email?.toLowerCase() === ownerEmail;
  let status: ReturnType<typeof sessionLockStatus> = "expired";
  if (authorized && user && gate) {
    const { data: { session } } = await client.auth.getSession();
    status = sessionLockStatus(gate, sessionId(session?.access_token), user.id);
  }

  if (isLogin) {
    return respond(!request.nextUrl.search && status === "active"
      ? NextResponse.redirect(new URL("/inicio", request.url))
      : NextResponse.next({ request }));
  }
  if (status === "expired") {
    return respond(pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Sesión expirada." }, { status: 401 })
      : NextResponse.redirect(new URL("/iniciar-sesion", request.url), 303));
  }
  if (pathname === lockPath) {
    return respond(status === "locked" ? NextResponse.next({ request }) : NextResponse.redirect(new URL("/inicio", request.url), 303));
  }
  if (status === "locked") {
    return respond(pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Sesión bloqueada." }, { status: 423 })
      : NextResponse.redirect(new URL(lockPath, request.url), 303));
  }
  return respond(NextResponse.next({ request }));
}
