import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { messages } = vi.hoisted(() => ({ messages: [] as unknown[] }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => [initial, (next: unknown) => messages.push(next)],
}));

import { DocumentActions } from "./document-actions";

describe("compartir el PDF existente", () => {
  const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
  const blob = new Blob(["%PDF-prueba"], { type: "application/pdf" });

  beforeEach(() => {
    messages.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal("document", { createElement: vi.fn(() => link), body: { appendChild: vi.fn() } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: async () => blob }));
    vi.stubGlobal("navigator", {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:pdf-local");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    link.href = "";
    link.click.mockClear();
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  async function share() {
    const tree = DocumentActions({ quoteId: 12, quoteNumber: 11, title: "Cotización", revisionNumber: 1 });
    const buttons = tree.props.children as { props?: { className?: string; onClick?: () => Promise<void> } }[];
    await buttons.find((button) => button?.props?.className === "primary-button")?.props?.onClick?.();
  }

  it("descarga el blob ya recibido sin volver a pedir el PDF al servidor", async () => {
    await share();
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/cotizaciones/12/pdf?revision=1");
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(link.href).toBe("blob:pdf-local");
    expect(link.download).toBe("Cotizacion-COT-000011-R1.pdf");
    expect(link.click).toHaveBeenCalledOnce();
    expect(messages).toContain("Este navegador no permite compartir archivos. El PDF fue descargado para que puedas enviarlo.");
    vi.advanceTimersByTime(60_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:pdf-local");
  });

  it("conserva la hoja nativa de compartir cuando admite el archivo", async () => {
    const nativeShare = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: nativeShare, canShare: () => true });
    await share();
    expect(nativeShare).toHaveBeenCalledOnce();
    expect(link.click).not.toHaveBeenCalled();
    expect(messages).toContain("Documento compartido.");
  });

  it("conserva el mensaje de cancelación sin iniciar una descarga", async () => {
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(new DOMException("Cancelado", "AbortError")) });
    await share();
    expect(link.click).not.toHaveBeenCalled();
    expect(messages).toContain("No se compartió el archivo.");
  });

  it("mantiene el error cuando el servidor no entrega el PDF", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    await share();
    expect(link.click).not.toHaveBeenCalled();
    expect(messages).toContain("No fue posible compartir el archivo. Puedes descargarlo y enviarlo manualmente.");
  });
});
