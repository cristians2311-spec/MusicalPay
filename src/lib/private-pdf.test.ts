import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPrivatePdf } from "./private-pdf";

describe("descarga de PDF privado", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("acepta un PDF con MIME y cabecera válidos", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("%PDF-1.7\n", { headers: { "Content-Type": "application/pdf" } })));
    await expect((await fetchPrivatePdf("/api/documento")).text()).resolves.toBe("%PDF-1.7\n");
  });

  it("pide recuperar la sesión si la petición termina en la página de acceso", async () => {
    const response = new Response("<html>Iniciar sesión</html>", { headers: { "Content-Type": "text/html" } });
    Object.defineProperties(response, { redirected: { value: true }, url: { value: "https://app.example/iniciar-sesion" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(fetchPrivatePdf("/api/documento")).rejects.toMatchObject({ status: 401 });
  });

  it.each(["text/html", "application/pdf"])("rechaza un cuerpo HTML con tipo %s", async (mime) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Sin archivo</html>", { headers: { "Content-Type": mime } })));
    await expect(fetchPrivatePdf("/api/documento")).rejects.toMatchObject({ status: 502 });
  });
});
