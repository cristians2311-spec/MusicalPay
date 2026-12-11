import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetAllCookies } from "@supabase/ssr";
import { idleMs, makeSessionLock, sealSessionValue, sessionLockCookie } from "@/lib/auth/session-lock";

const { setCookies, auth } = vi.hoisted(() => ({
  setCookies: { value: undefined as SetAllCookies | undefined },
  auth: { getClaims: vi.fn(), getUser: vi.fn(), getSession: vi.fn() },
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll: SetAllCookies } }) => {
    setCookies.value = options.cookies.setAll;
    return { auth };
  },
}));
vi.mock("@/lib/env", () => ({
  getSupabaseConfig: () => ({ supabaseUrl: "http://localhost", supabasePublishableKey: "test" }),
  hasSupabaseConfig: () => true,
}));
vi.mock("@/lib/server-env", () => ({ getAuthorizedOwnerEmail: () => "owner@example.com" }));

import { createRequestAuth, preventSessionCaching, redirectSession } from "./session-response";
import { updateSession } from "./proxy";

const now = 1_800_000_000_000;
const user = { id: "owner-id", email: "owner@example.com" };
const sid = "owner-session";
const claims = { sub: user.id, email: user.email, session_id: sid };
const accessToken = `jwt.${Buffer.from(JSON.stringify({ session_id: sid })).toString("base64url")}.signature`;

function requestWithLock(path: string, method = "GET", lastActive = now) {
  const lock = makeSessionLock(accessToken, user.id, true)!;
  const signed = sealSessionValue({ ...lock, lastActive }, "session")!;
  return new NextRequest(`http://localhost:3000${path}`, { method, headers: { Cookie: `${sessionLockCookie}=${signed}` } });
}

describe("respuestas de sesión", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("MUSICALPAY_SESSION_SECRET", "musicalpay-test-session-secret-with-32-characters");
    vi.spyOn(Date, "now").mockReturnValue(now);
    auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    auth.getClaims.mockResolvedValue({ data: { claims }, error: null });
    auth.getSession.mockResolvedValue({ data: { session: { access_token: accessToken } }, error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("conserva cambios de cookies y cabeceras del SDK al redirigir", async () => {
    const request = new NextRequest("http://localhost/auth/callback");
    const { respond } = createRequestAuth(request);
    await setCookies.value?.(
      [{ name: "session", value: "valor-de-prueba", options: { httpOnly: true, path: "/" } }],
      { "Cache-Control": "private, no-store", Expires: "0" },
    );
    await setCookies.value?.(
      [{ name: "verifier", value: "", options: { maxAge: 0, path: "/" } }],
      {},
    );
    const response = respond(redirectSession("/inicio"));

    expect(request.cookies.get("session")?.value).toBe("valor-de-prueba");
    expect(response.cookies.get("session")?.httpOnly).toBe(true);
    expect(response.cookies.get("verifier")?.maxAge).toBe(0);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Expires")).toBe("0");
    expect(response.headers.get("Location")).toBe("/inicio");
  });

  it("impide caché compartida también en respuestas sin cambios de cookies", () => {
    const response = preventSessionCaching(NextResponse.next());
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(response.headers.get("Pragma")).toBe("no-cache");
  });

  it("entrega al proxy de Next una URL absoluta para redirigir desde una ruta privada", async () => {
    const response = await updateSession(new NextRequest("http://127.0.0.1:3126/inicio"));
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("Location") ?? "").pathname).toBe("/iniciar-sesion");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it("permite abrir la recuperación por código sin sesión y sin caché", async () => {
    const response = await updateSession(new NextRequest("https://musicalpay.example.com/recuperar-contrasena"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it.each(["/inicio", "/cotizaciones", "/eventos", "/eventos/17", "/cobros", "/pagos"])(
    "deja la consulta del usuario al servidor de la página %s con un token y bloqueo coincidentes",
    async (path) => {
      const response = await updateSession(requestWithLock(path));
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(auth.getClaims).toHaveBeenCalledOnce();
      expect(auth.getUser).not.toHaveBeenCalled();
    },
  );

  it("propaga la renovación del token en la ruta de lectura", async () => {
    auth.getClaims.mockImplementationOnce(async () => {
      await setCookies.value?.(
        [{ name: "renewed-session", value: "test-token", options: { httpOnly: true, path: "/" } }],
        { "Cache-Control": "private, no-store" },
      );
      return { data: { claims }, error: null };
    });
    const request = requestWithLock("/inicio");
    const response = await updateSession(request);

    expect(request.cookies.get("renewed-session")?.value).toBe("test-token");
    expect(response.cookies.get("renewed-session")?.value).toBe("test-token");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it("vuelve a la verificación remota si el token pertenece a otra sesión", async () => {
    auth.getClaims.mockResolvedValueOnce({ data: { claims: { ...claims, session_id: "other-session" } }, error: null });
    const response = await updateSession(requestWithLock("/eventos/17"));
    expect(auth.getUser).toHaveBeenCalledOnce();
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("Location") ?? "").pathname).toBe("/iniciar-sesion");
  });

  it("redirige al bloqueo por inactividad antes de mostrar la ruta de lectura", async () => {
    auth.getUser.mockResolvedValueOnce({ data: { user }, error: null });
    const response = await updateSession(requestWithLock("/inicio", "GET", now - idleMs));
    expect(auth.getClaims).not.toHaveBeenCalled();
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("Location") ?? "").pathname).toBe("/sesion-bloqueada");
  });

  it.each([["POST", "/eventos/17"], ["GET", "/api/cotizaciones/17/pdf"], ["GET", "/configuracion/seguridad"]])(
    "conserva la comprobación remota en %s %s",
    async (method, path) => {
      auth.getUser.mockResolvedValueOnce({ data: { user }, error: null });
      const response = await updateSession(requestWithLock(path, method));
      expect(response.status).toBe(200);
      expect(auth.getClaims).not.toHaveBeenCalled();
      expect(auth.getUser).toHaveBeenCalledOnce();
    },
  );
});
