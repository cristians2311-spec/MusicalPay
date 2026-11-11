import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { formatCop } from "@/features/quotes/domain";
import { debtStateLabels, formatPaymentDate, type MemberStatement } from "./member-accounts";

const width = 595.28;
const height = 841.89;
const left = 40;
const right = width - left;
const ink = rgb(0.14, 0.15, 0.14);
const muted = rgb(0.36, 0.38, 0.36);
const accent = rgb(0.65, 0.26, 0.15);
const line = rgb(0.85, 0.86, 0.83);
const paper = rgb(0.96, 0.95, 0.93);
const title = "Estado de cuenta de pagos pendientes";
const issuedFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", hour12: true, timeZone: "America/Bogota" });

export async function generateStatementPdf(statement: MemberStatement, issuedAt: Date, logoBytes?: Uint8Array) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator("MusicalPay");
  pdf.setCreationDate(issuedAt);
  const [regular, bold] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  const logo = logoBytes ? await pdf.embedPng(logoBytes) : null;
  const charset = new Set(regular.getCharacterSet());
  const clean = (value: string) => Array.from(value.normalize("NFC").replace(/\s+/g, " "), (char) => charset.has(char.codePointAt(0)!) ? char : "?").join("");
  const wrap = (value: string, max: number, size = 10, font = regular) => {
    const lines: string[] = [];
    let current = "";
    for (const word of clean(value).trim().split(" ")) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= max) { current = next; continue; }
      if (current) lines.push(current);
      current = "";
      for (const char of word) {
        if (font.widthOfTextAtSize(current + char, size) > max) {
          lines.push(current);
          current = "";
        }
        current += char;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  let page = pdf.addPage([width, height]);
  let y = 0;
  function text(value: string, x: number, baseline: number, size = 10, font: PDFFont = regular, color = ink) {
    page.drawText(clean(value), { x, y: baseline, size, font, color });
  }
  function alignRight(value: string, x: number, baseline: number, size = 10, font = regular, color = ink) {
    text(value, x - font.widthOfTextAtSize(clean(value), size), baseline, size, font, color);
  }
  function rule(at: number) {
    page.drawLine({ start: { x: left, y: at }, end: { x: right, y: at }, thickness: 0.6, color: line });
  }
  function pageHeader(continued: boolean) {
    page.drawRectangle({ x: left, y: height - 36, width: right - left, height: 2, color: accent });
    if (logo) {
      const size = logo.scaleToFit(48, 48);
      page.drawImage(logo, { ...size, x: left, y: height - 89 });
    }
    const brandX = left + (logo ? 60 : 0);
    text("MUSICALPAY  /  CRISTIAN SANTIAGO MUSIC", brandX, height - 56, 9, bold, accent);
    text(title, brandX, height - 81, 19, bold);
    y = height - 114;
    const nameSize = continued ? 13 : 21;
    for (const nameLine of wrap(statement.name, right - left, nameSize, bold)) {
      text(nameLine, left, y, nameSize, bold);
      y -= nameSize + 4;
    }
    text(`Emitido: ${issuedFormat.format(issuedAt)} · Colombia`, left, y, 10, regular, muted);
    y -= 31;
  }
  function nextPage() {
    page = pdf.addPage([width, height]);
    pageHeader(true);
  }

  pageHeader(false);
  const totals = [
    ["Total generado", statement.generatedCop],
    ["Total pagado y aplicado", statement.paidCop],
    ["Saldo pendiente", statement.pendingCop],
  ] as const;
  const cellWidth = (right - left - 20) / 3;
  totals.forEach(([label, amount], i) => {
    const x = left + i * (cellWidth + 10);
    page.drawRectangle({ x, y: y - 50, width: cellWidth, height: 63, color: paper });
    text(label, x + 10, y - 6, 9, bold, muted);
    text(formatCop(amount), x + 10, y - 32, 17, bold, i === 2 ? accent : ink);
  });
  y -= 78;
  text("Importes en pesos colombianos (COP). No es factura ni comprobante de pago.", left, y, 9, regular, muted);
  y -= 30;

  type Column = { label: string; x: number };
  function tableHeader(heading: string, columns: Column[]) {
    text(heading, left, y, 13, bold);
    y -= 23;
    text("Detalle", left, y, 9, bold, muted);
    columns.forEach(({ label, x }) => alignRight(label, x, y, 9, bold, muted));
    rule(y - 8);
    y -= 24;
  }
  function drawTable(heading: string, columns: Column[], rows: { lines: string[]; amounts: number[] }[], empty: string) {
    if (y < 145) nextPage();
    tableHeader(heading, columns);
    if (!rows.length) {
      text(empty, left, y, 10, regular, muted);
      y -= 26;
      return;
    }
    for (const row of rows) {
      if (y - row.lines.length * 14 < 57) {
        nextPage();
        tableHeader(heading, columns);
      }
      row.lines.forEach((value, index) => {
        if (y < 72) {
          nextPage();
          tableHeader(heading, columns);
        }
        text(value, left, y, 10, index === 0 ? bold : regular, index === 0 ? ink : muted);
        if (index === 0) row.amounts.forEach((amount, i) => alignRight(formatCop(amount), columns[i].x, y, 10, i === columns.length - 1 ? bold : regular));
        y -= 14;
      });
      rule(y + 2);
      y -= 12;
    }
    y -= 14;
  }

  drawTable("Presentaciones realizadas", [{ label: "Generado", x: 367 }, { label: "Pagado", x: 460 }, { label: "Pendiente", x: right }],
    statement.events.map((event) => ({
      lines: [...wrap(event.title, 230, 10, bold), ...wrap(`${event.code} · ${formatPaymentDate(event.date)} · ${debtStateLabels[event.state]}`, 235)],
      amounts: [event.generatedCop, event.paidCop, event.pendingCop],
    })), "No hay presentaciones con obligaciones reconocidas.");
  drawTable("Pagos registrados", [{ label: "Registrado", x: 440 }, { label: "Aplicado", x: right }],
    statement.payments.map((payment) => ({
      lines: [`P-${String(payment.number).padStart(4, "0")} · ${formatPaymentDate(payment.date)}`,
        ...wrap(payment.eventCodes.length ? payment.eventCodes.join(", ") : "Sin aplicar a presentaciones", 302)],
      amounts: [payment.amountCop, payment.appliedCop],
    })), "No hay pagos registrados.");

  pdf.getPages().forEach((sheet, index, pages) => {
    page = sheet;
    rule(49);
    text("MusicalPay · Estado de cuenta", left, 32, 8, regular, muted);
    alignRight(`${index + 1} / ${pages.length}`, right, 32, 8, regular, muted);
  });
  return pdf.save();
}
