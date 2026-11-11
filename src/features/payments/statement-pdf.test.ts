import { describe, expect, it } from "vitest";
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";
import { buildMemberAccounts, getStatementPayments, type MemberObligation } from "./member-accounts";
import { generateStatementPdf } from "./statement-pdf";

function row(id: number, amount: number, paid: number): MemberObligation {
  return {
    id, member_id: 1, recognized_amount_cop: amount,
    event: { id, event_number: id, occasion: `Presentación ${id}`, event_date: "2026-11-08", operational_status: "performed" },
    allocations: paid ? [{ payment_id: 1, amount_cop: paid }] : [],
  };
}

async function readPdf(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const decoder = new TextDecoder("windows-1252");
  const text = doc.getPages().flatMap((page) => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((entry) => doc.context.lookup(entry)) : [contents];
    return streams.flatMap((stream) => {
      if (!(stream instanceof PDFRawStream)) return [];
      const operators = decoder.decode(decodePDFRawStream(stream).decode());
      return Array.from(operators.matchAll(/<([\da-f]+)>\s+Tj/gi), ([, hex]) => decoder.decode(Buffer.from(hex, "hex")));
    });
  }).join("\n");
  return { doc, text };
}

describe("PDF del estado de cuenta", () => {
  it("imprime las mismas cifras por evento, los tres totales y un solo pago agrupado", async () => {
    const [account] = buildMemberAccounts([{ id: 1, name: "Luis Pérez" }], [row(1, 90_000, 40_000), row(2, 80_000, 80_000), row(3, 115_000, 0)]);
    const payments = getStatementPayments(account, [{ id: 1, payment_number: 7, amount_cop: 120_000, paid_on: "2026-11-10", allocations: [{ id: 1 }] }]);
    const { doc, text } = await readPdf(await generateStatementPdf({ ...account, payments }, new Date("2026-11-11T17:45:00Z")));
    expect(doc.getPageCount()).toBe(1);
    expect(text).toContain("Estado de cuenta de pagos pendientes");
    expect(text).toContain("Luis Pérez");
    expect(text).toContain("12:45");
    for (const amount of ["285.000", "120.000", "165.000", "90.000", "80.000", "115.000", "50.000"]) expect(text).toContain(amount);
    for (const event of ["Presentación 1", "Presentación 2", "Presentación 3"]) expect(text).toContain(event);
    expect(text.match(/P-0007/g)).toHaveLength(1);
    expect(text).toContain("Pago parcial");
  });

  it("pagina un historial extenso y conserva el último evento", async () => {
    const [account] = buildMemberAccounts([{ id: 1, name: "Intérprete " + "A".repeat(150) }], Array.from({ length: 45 }, (_, index) => row(index + 1, 100_000, 0)));
    const { doc, text } = await readPdf(await generateStatementPdf({ ...account, payments: [] }, new Date("2026-11-11T17:45:00Z")));
    expect(doc.getPageCount()).toBeGreaterThan(1);
    expect(text).toContain("Presentación 1\n");
    expect(text).toContain("Presentación 45\n");
  });
});
