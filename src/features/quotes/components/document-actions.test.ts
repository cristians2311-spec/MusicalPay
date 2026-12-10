import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { hooks } = vi.hoisted(() => ({ hooks: { cursor: 0, values: [] as unknown[] } }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState(initial: unknown) {
    const index = hooks.cursor++;
    if (!(index in hooks.values)) hooks.values[index] = initial;
    return [hooks.values[index], (next: unknown) => { hooks.values[index] = next; }];
  },
}));

import { DocumentActions } from "./document-actions";

type Props = { children?: ReactNode; className?: string; role?: string; href?: string; disabled?: boolean; onClick?: () => Promise<void> };
type ExpirationProps = Pick<Parameters<typeof DocumentActions>[0], "expiresOn" | "expired">;

function renderActions(expiration: ExpirationProps = {}) {
  hooks.cursor = 0;
  const tree = DocumentActions({ quoteId: 12, quoteNumber: 11, title: "Cotización", revisionNumber: 1, ...expiration });
  return Children.toArray(tree.props.children).filter((item): item is ReactElement<Props> => isValidElement<Props>(item));
}

function actionButton(className: string, expiration?: ExpirationProps) {
  const button = renderActions(expiration).find((node) => node.props.className === className);
  if (!button?.props.onClick) throw new Error(`Falta el botón ${className}`);
  return { label: button.props.children, click: button.props.onClick, disabled: button.props.disabled };
}

const shareButton = (expiration?: ExpirationProps) => actionButton("primary-button", expiration);
const status = () => renderActions().find((node) => node.props.role === "status");
const statusText = () => Children.toArray(status()?.props.children).filter((child) => typeof child === "string").join("").trim();

describe("compartir el PDF existente", () => {
  const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
  const blob = new Blob(["%PDF-prueba"], { type: "application/pdf" });
  const fetchPdf = vi.fn<typeof fetch>();

  beforeEach(() => {
    hooks.values.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal("document", { createElement: vi.fn(() => link), body: { appendChild: vi.fn() } });
    const response = new Response(blob, { headers: { "Content-Type": "application/pdf" } });
    vi.spyOn(response, "blob").mockResolvedValue(blob);
    fetchPdf.mockReset().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchPdf);
    vi.stubGlobal("navigator", {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:pdf-local");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    link.href = "";
    link.download = "";
    link.click.mockClear();
  });

  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("descarga el blob ya recibido cuando el navegador no admite compartir archivos", async () => {
    await shareButton().click();
    expect(fetchPdf).toHaveBeenCalledExactlyOnceWith("/api/cotizaciones/12/pdf?revision=1&compartir=1", { cache: "no-store" });
    expect(URL.createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
    expect(link.href).toBe("blob:pdf-local");
    expect(link.download).toBe("Cotizacion-COT-000011-R1.pdf");
    expect(link.click).toHaveBeenCalledOnce();
    expect(statusText()).toContain("Se descargó el PDF");
    vi.advanceTimersByTime(60_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:pdf-local");
  });

  it("prepara con un clic y abre la hoja nativa dentro del segundo clic sin volver a descargar", async () => {
    const nativeShare = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: nativeShare, canShare: () => true });
    await shareButton().click();
    expect(nativeShare).not.toHaveBeenCalled();
    expect(shareButton().label).toBe("Abrir menú de compartir");
    expect(statusText()).toContain("El PDF está listo");

    const sharing = shareButton().click();
    expect(nativeShare).toHaveBeenCalledOnce();
    await sharing;
    const [file] = nativeShare.mock.calls[0][0].files ?? [];
    expect(file.name).toBe("Cotizacion-COT-000011-R1.pdf");
    expect(file.type).toBe("application/pdf");
    expect(await file.text()).toBe("%PDF-prueba");
    expect(fetchPdf).toHaveBeenCalledOnce();
    expect(link.click).not.toHaveBeenCalled();
    expect(statusText()).toBe("Documento compartido.");
  });

  it("permite volver a abrir la hoja tras cancelar sin descargar ni pedir de nuevo el archivo", async () => {
    const nativeShare = vi.fn().mockRejectedValueOnce(new DOMException("Cancelado", "AbortError")).mockResolvedValueOnce(undefined);
    vi.stubGlobal("navigator", { share: nativeShare });
    await shareButton().click();
    await shareButton().click();
    expect(statusText()).toBe("No se compartió el archivo.");
    expect(link.click).not.toHaveBeenCalled();
    expect(shareButton().label).toBe("Abrir menú de compartir");
    await shareButton().click();
    expect(nativeShare).toHaveBeenCalledTimes(2);
    expect(fetchPdf).toHaveBeenCalledOnce();
  });

  it("muestra el enlace de inicio de sesión si el acceso al PDF venció", async () => {
    fetchPdf.mockResolvedValue(new Response(null, { status: 401 }));
    const nativeShare = vi.fn();
    vi.stubGlobal("navigator", { share: nativeShare });
    await shareButton().click();
    expect(nativeShare).not.toHaveBeenCalled();
    expect(link.click).not.toHaveBeenCalled();
    expect(statusText()).toContain("Vuelve a iniciar sesión con la cuenta autorizada");
    const login = Children.toArray(status()?.props.children).find((item) => isValidElement<Props>(item) && item.props.href === "/iniciar-sesion");
    expect(login).toBeDefined();
  });

  it("muestra un error y no prepara un documento para compartir cuando el cuerpo es HTML", async () => {
    fetchPdf.mockResolvedValue(new Response("<html>Sin PDF</html>", { headers: { "Content-Type": "application/pdf" } }));
    const nativeShare = vi.fn();
    vi.stubGlobal("navigator", { share: nativeShare });
    await shareButton().click();
    expect(nativeShare).not.toHaveBeenCalled();
    expect(link.click).not.toHaveBeenCalled();
    expect(shareButton().label).toBe("Compartir PDF");
    expect(statusText()).toBe("No fue posible preparar el PDF. Inténtalo de nuevo.");
  });

  it("deshabilita compartir una cotización vencida y conserva la descarga de su copia", async () => {
    const expired = { expired: true };
    expect(shareButton(expired).disabled).toBe(true);
    await shareButton(expired).click();
    expect(fetchPdf).not.toHaveBeenCalled();

    await actionButton("secondary-button", expired).click();
    expect(fetchPdf).toHaveBeenCalledExactlyOnceWith("/api/cotizaciones/12/pdf?revision=1", { cache: "no-store" });
    expect(link.download).toBe("Cotizacion-COT-000011-R1-VIGENCIA-VENCIDA.pdf");
  });

  it("bloquea un PDF ya preparado al pasar la medianoche en Colombia", async () => {
    const nativeShare = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: nativeShare });
    const expiration = { expiresOn: "2026-12-10" };
    vi.setSystemTime(new Date("2026-12-11T04:59:00Z"));
    await shareButton(expiration).click();
    expect(shareButton(expiration).label).toBe("Abrir menú de compartir");

    vi.setSystemTime(new Date("2026-12-11T05:00:00Z"));
    await shareButton(expiration).click();
    expect(shareButton(expiration).disabled).toBe(true);
    expect(nativeShare).not.toHaveBeenCalled();
    expect(link.click).not.toHaveBeenCalled();
  });

  it("deshabilita compartir si el servidor detecta que la vigencia ya terminó", async () => {
    fetchPdf.mockResolvedValue(new Response(null, { status: 409 }));
    await shareButton().click();
    expect(shareButton().disabled).toBe(true);
    expect(statusText()).toContain("Vigencia vencida");
    expect(link.click).not.toHaveBeenCalled();
  });
});
