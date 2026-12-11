import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, findOwnerContext, getPublicQuoteDocument } = vi.hoisted(() => ({
  createClient: vi.fn(), findOwnerContext: vi.fn(), getPublicQuoteDocument: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext }));
vi.mock("./public-document", () => ({ getPublicQuoteDocument }));

import { GET } from "@/app/api/cotizaciones/[id]/pdf/route";
import { issueStoredQuote, renderQuotePdf } from "./stored-pdf";

const fixture = {
  quoteId: 47, quoteNumber: 23, revisionId: 71, revisionNumber: 2, issuedDocumentId: 5,
  clientName: "Cliente de prueba", clientPhone: null, occasion: "Cumpleaños",
  eventDate: "2026-11-30", startsAt: null, venue: "Salón de prueba", address: null,
  expiresOn: "2026-11-25", generalConditions: null,
  options: [{ optionNumber: 1, name: "Presentación", priceCop: 500_000, halfTandaUnits: 2, breakMinutes: 0, requiredAdvanceCop: null, customerConditions: null }],
};
const params = { params: Promise.resolve({ id: String(fixture.quoteId) }) };
const url = "http://localhost/api/cotizaciones/47/pdf?revision=2";
const owner = { bandId: 3, userId: "00000000-0000-4000-8000-000000000001" };
const prepared = { issued: false, pdf: fixture, sourceSha256: "a".repeat(64) };

describe("PDF privado de la cotización", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-25T21:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("vincula el documento generado por el servidor después de almacenarlo", async () => {
    const order: string[] = [];
    let storagePath: string;
    const rpc = vi.fn(async (name: string) => {
      order.push(name);
      return { data: name === "prepare_quote_issue" ? prepared : { issued: true, storagePath }, error: null };
    });
    const upload = vi.fn(async (key: string, bytes: Buffer) => {
      order.push("upload");
      storagePath = key;
      expect(bytes.toString("ascii", 0, 5)).toBe("%PDF-");
      return { error: null };
    });
    const db = { rpc, storage: { from: () => ({ upload }) } } as unknown as Parameters<typeof issueStoredQuote>[0];
    await issueStoredQuote(db, owner, fixture.quoteId, fixture.revisionId);

    const [key, bytes] = upload.mock.calls[0];
    const fileHash = createHash("sha256").update(bytes).digest("hex");
    const attempt = key.slice(`3/cotizaciones/71/${fileHash}-`.length, -4);
    expect(key).toMatch(new RegExp(`^3/cotizaciones/71/${fileHash}-[a-f0-9-]{36}\\.pdf$`));
    expect(rpc).toHaveBeenLastCalledWith("finish_quote_issue", {
      requested_actor: owner.userId, requested_quote_id: 47, requested_revision_id: 71, expected_source_sha256: prepared.sourceSha256,
      file_sha256: fileHash, file_size_bytes: bytes.length, upload_attempt: attempt,
    });
    expect(order).toEqual(["prepare_quote_issue", "upload", "finish_quote_issue"]);
  });

  it("conserva el borrador cuando falla el guardado y verifica un objeto cuya carga no se confirmó", async () => {
    const bytes = await renderQuotePdf(fixture);
    const rpc = vi.fn().mockResolvedValueOnce({ data: prepared });
    const download = vi.fn().mockResolvedValueOnce({ error: { message: "Registro no disponible" } });
    const upload = vi.fn().mockResolvedValue({ error: { message: "No se confirmó la carga" } });
    const remove = vi.fn().mockResolvedValue({ error: null });
    const db = { rpc, storage: { from: () => ({ upload, download, remove }) } } as unknown as Parameters<typeof issueStoredQuote>[0];

    await expect(issueStoredQuote(db, owner, fixture.quoteId, fixture.revisionId)).rejects.toThrow("recuperar");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);

    rpc.mockResolvedValueOnce({ data: prepared }).mockImplementationOnce(async () => ({ data: { issued: true, storagePath: upload.mock.calls[1][0] } }));
    download.mockResolvedValueOnce({ data: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }) });
    await expect(issueStoredQuote(db, owner, fixture.quoteId, fixture.revisionId)).resolves.toBeUndefined();
    expect(upload.mock.calls[1][0]).not.toEqual(upload.mock.calls[0][0]);
    expect(rpc.mock.calls.at(-1)?.[0]).toBe("finish_quote_issue");
  });

  it("limpia solo su archivo si una emisión concurrente ya archivó la revisión", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: prepared })
      .mockResolvedValueOnce({ data: { issued: true, storagePath: "archivo-de-la-otra-emision" } });
    const upload = vi.fn().mockResolvedValue({ error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    const db = { rpc, storage: { from: () => ({ upload, remove }) } } as unknown as Parameters<typeof issueStoredQuote>[0];
    await issueStoredQuote(db, owner, fixture.quoteId, fixture.revisionId);
    expect(remove).toHaveBeenCalledExactlyOnceWith([upload.mock.calls[0][0]]);
  });

  it("conserva el archivo si la base no confirma el resultado de la emisión", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: prepared }).mockResolvedValueOnce({ error: { code: "", message: "Resultado no confirmado" } });
    const remove = vi.fn();
    const db = { rpc, storage: { from: () => ({ upload: vi.fn().mockResolvedValue({ error: null }), remove }) } } as unknown as Parameters<typeof issueStoredQuote>[0];
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(issueStoredQuote(db, owner, fixture.quoteId, fixture.revisionId)).rejects.toMatchObject({ code: "" });
      expect(remove).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it("elimina su archivo cuando PostgreSQL confirma que no se emitió la revisión", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: prepared }).mockResolvedValueOnce({ error: { code: "22023" } });
    const upload = vi.fn().mockResolvedValue({ error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    const db = { rpc, storage: { from: () => ({ upload, remove }) } } as unknown as Parameters<typeof issueStoredQuote>[0];
    await expect(issueStoredQuote(db, owner, fixture.quoteId, fixture.revisionId)).rejects.toMatchObject({ code: "22023" });
    expect(remove).toHaveBeenCalledExactlyOnceWith([upload.mock.calls[0][0]]);
  });

  it("mantiene el borrador antes de activar las funciones de emisión nuevas", async () => {
    const error = { code: "PGRST202" };
    const rpc = vi.fn().mockResolvedValue({ error });
    const db = { rpc } as unknown as Parameters<typeof issueStoredQuote>[0];
    await expect(issueStoredQuote(db, owner, fixture.quoteId, fixture.revisionId)).rejects.toMatchObject(error);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("prepare_quote_issue", expect.objectContaining({ requested_actor: owner.userId }));
  });

  it("entrega el mismo archivo privado al ver o descargar y rechaza una alteración", async () => {
    findOwnerContext.mockResolvedValue({ context: { bandId: 3 } });
    getPublicQuoteDocument.mockResolvedValue(fixture);
    const bytes = await renderQuotePdf(fixture);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const filters: [string, unknown][] = [];
    const query = {
      select: () => query,
      eq: (field: string, value: unknown) => { filters.push([field, value]); return query; },
      is: () => query,
      maybeSingle: async () => ({
        data: {
          storage_bucket: "issued-documents", storage_path: `3/cotizaciones/71/${sha256}-${owner.userId}.pdf`,
          mime_type: "application/pdf", size_bytes: bytes.length, sha256, quote_source_sha256: prepared.sourceSha256,
        },
      }),
    };
    const makeBlob = (value: Buffer) => new Blob([new Uint8Array(value)], { type: "application/pdf" });
    const download = vi.fn().mockResolvedValue({ data: makeBlob(bytes) });
    createClient.mockResolvedValue({ from: () => query, storage: { from: () => ({ download }) } });

    const preview = await GET(new Request(url + "&vista=1"), params);
    const file = await GET(new Request(url), params);
    const share = await GET(new Request(url + "&compartir=1"), params);
    expect(preview.headers.get("content-disposition")).toMatch(/^inline/);
    expect(file.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(file.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await preview.arrayBuffer()).equals(bytes)).toBe(true);
    expect(Buffer.from(await file.arrayBuffer()).equals(bytes)).toBe(true);
    expect(Buffer.from(await share.arrayBuffer()).equals(bytes)).toBe(true);
    expect(filters).toContainEqual(["band_id", 3]);
    expect(filters).toContainEqual(["quote_revision_id", 71]);

    const damaged = Buffer.from(bytes);
    damaged[damaged.length - 20] ^= 1;
    download.mockResolvedValueOnce({ data: makeBlob(damaged) });
    expect((await GET(new Request(url), params)).status).toBe(500);
  });

  it("mantiene los PDF anteriores y bloquea a quien no tiene sesión autorizada", async () => {
    findOwnerContext.mockResolvedValueOnce({ context: null });
    expect((await GET(new Request(url), params)).status).toBe(403);
    expect(getPublicQuoteDocument).not.toHaveBeenCalled();

    findOwnerContext.mockResolvedValueOnce({ context: { bandId: 3 } });
    getPublicQuoteDocument.mockResolvedValueOnce({ ...fixture, issuedDocumentId: null });
    const response = await GET(new Request(url), params);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer()).toString("ascii", 0, 5)).toBe("%PDF-");
    expect(createClient).not.toHaveBeenCalled();
  });

  it("bloquea compartir al vencer y descarga una copia marcada sin alterar el archivo emitido", async () => {
    vi.setSystemTime(new Date("2026-11-26T05:00:00Z"));
    findOwnerContext.mockResolvedValue({ context: { bandId: 3 } });
    getPublicQuoteDocument.mockResolvedValue(fixture);

    const share = await GET(new Request(url + "&compartir=1"), params);
    expect(share.status).toBe(409);
    expect(await share.text()).toContain("Vigencia vencida");
    const response = await GET(new Request(url), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("-VIGENCIA-VENCIDA.pdf");
    const copy = await PDFDocument.load(await response.arrayBuffer());
    expect(copy.getTitle()).toContain("Vigencia vencida");
    expect(copy.getPage(0).getWidth()).toBe(360);
    expect(createClient).not.toHaveBeenCalled();
  });
});
