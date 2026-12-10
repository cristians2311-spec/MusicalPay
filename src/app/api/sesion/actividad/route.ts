import { type NextRequest, NextResponse } from "next/server";

import { idleMs, lockCookieOptions, readSessionLock, sealSessionValue, sessionId, sessionLockCookie, sessionLockStatus } from "@/lib/auth/session-lock";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createRequestAuth, preventSessionCaching } from "@/lib/supabase/session-response";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return preventSessionCaching(NextResponse.json({ error: "Origen no autorizado." }, { status: 403 }));
  }
  const { client, respond } = createRequestAuth(request);
  const lock = readSessionLock(request.cookies.get(sessionLockCookie)?.value);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user || user.email?.toLowerCase() !== getAuthorizedOwnerEmail()) {
    return respond(NextResponse.json({ error: "Sesión expirada." }, { status: 401 }));
  }
  const { data: { session } } = await client.auth.getSession();
  const now = Date.now();
  const status = sessionLockStatus(lock, sessionId(session?.access_token), user.id, now);
  if (!lock || status !== "active") {
    return respond(NextResponse.json({ error: "Sesión bloqueada." }, { status: status === "locked" ? 423 : 401 }));
  }
  const renewed = { ...lock, lastActive: now };
  const value = sealSessionValue(renewed, "session");
  if (!value) return respond(NextResponse.json({ error: "Sesión expirada." }, { status: 401 }));
  const response = respond(NextResponse.json({ deadline: Math.min(renewed.expires, now + idleMs) }));
  response.cookies.set(sessionLockCookie, value, lockCookieOptions(renewed));
  return response;
}
