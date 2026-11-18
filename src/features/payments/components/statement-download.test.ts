import { Children, isValidElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { messages, refresh, state, render } = vi.hoisted(() => ({
  messages: [] as unknown[], refresh: vi.fn(), state: [] as unknown[], render: { index: 0 },
}));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = render.index++;
    if (!(index in state)) state[index] = initial;
    return [state[index], (next: unknown) => { state[index] = next; messages.push(next); }];
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { StatementDownload } from "./statement-download";

function findShareButton(tree: ReactNode, label: string): (() => Promise<void>) | undefined {
  for (const node of Children.toArray(tree)) {
    if (!isValidElement<{ children?: ReactNode; onClick?: () => Promise<void> }>(node)) continue;
    if (node.type === "button" && Children.toArray(node.props.children).includes(label)) return node.props.onClick;
    const child = findShareButton(node.props.children, label);
    if (child) return child;
  }
}

describe("compartir estado de cuenta", () => {
  const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
  const body = "%PDF-estado";

  beforeEach(() => {
    messages.length = 0;
    state.length = 0;
    refresh.mockClear();
    link.click.mockClear();
    vi.useFakeTimers();
    vi.stubGlobal("document", { createElement: () => link, body: { appendChild: vi.fn() } });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { headers: { "Content-Type": "application/pdf" } })));
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:estado-local");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  async function share(label = "Compartir estado de cuenta") {
    render.index = 0;
    const click = findShareButton(StatementDownload({ memberId: 2, version: "actual" }), label);
    expect(click).toBeDefined();
    await click?.();
  }

  it("entrega el archivo PDF al menú de compartir, sin exponer el enlace privado", async () => {
    const nativeShare = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: nativeShare, canShare: () => true });
    await share();
    expect(nativeShare).not.toHaveBeenCalled();
    await share("Abrir menú de compartir");
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/pagos/2/pdf?version=actual", { cache: "no-store" });
    const data = nativeShare.mock.calls[0]?.[0];
    const file = data?.files?.[0];
    expect(file).toMatchObject({ name: "Estado-de-cuenta-2.pdf", type: "application/pdf" });
    expect(await file?.text()).toBe(body);
    expect(data?.url).toBeUndefined();
    expect(link.click).not.toHaveBeenCalled();
  });

  it("descarga el mismo archivo si el navegador no admite compartirlo", async () => {
    await share();
    expect(fetch).toHaveBeenCalledOnce();
    expect(link).toMatchObject({ href: "blob:estado-local", download: "Estado-de-cuenta-2.pdf" });
    expect(link.click).toHaveBeenCalledOnce();
  });

  it("usa la descarga si el navegador bloquea el menú nativo", async () => {
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(new DOMException("Bloqueado", "NotAllowedError")) });
    await share();
    await share("Abrir menú de compartir");
    expect(fetch).toHaveBeenCalledOnce();
    expect(link.click).toHaveBeenCalledOnce();
  });

  it("no descarga ni envía nada al cancelar el menú de compartir", async () => {
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(new DOMException("Cancelado", "AbortError")) });
    await share();
    await share("Abrir menú de compartir");
    expect(link.click).not.toHaveBeenCalled();
    expect(messages).toContain("No se compartió el estado de cuenta.");
  });

  it("actualiza la pantalla en vez de compartir una versión desactualizada", async () => {
    const nativeShare = vi.fn();
    vi.stubGlobal("navigator", { share: nativeShare });
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 409 }));
    await share();
    expect(refresh).toHaveBeenCalledOnce();
    expect(nativeShare).not.toHaveBeenCalled();
    expect(link.click).not.toHaveBeenCalled();
  });
});
