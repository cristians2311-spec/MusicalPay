import { NextResponse, type NextRequest } from "next/server";

import { hasSupabaseConfig } from "@/lib/env";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { createRequestAuth, preventSessionCaching } from "@/lib/supabase/session-response";

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/auth/callback" || pathname === "/acceso-no-autorizado") {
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
  const { data: { user }, error } = await client.auth.getUser();
  if ((!user || error) && !isLogin) {
    const response = pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Sesión expirada." }, { status: 401 })
      : NextResponse.redirect(new URL("/iniciar-sesion", request.url), 303);
    return respond(response);
  }

  if (isLogin && !request.nextUrl.search && user?.email &&
    user.email.toLowerCase() === getAuthorizedOwnerEmail()) {
    return respond(NextResponse.redirect(new URL("/inicio", request.url)));
  }

  return respond(NextResponse.next({ request }));
}
