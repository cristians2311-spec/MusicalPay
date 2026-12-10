import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

import { isPastBogotaDate } from "@/features/home/date";
import { formatCop } from "@/lib/formatting";
import { embedPdfFonts, normalizePdfText, validatePdfText } from "@/lib/pdf-fonts";
import { describeQuoteDuration } from "./document-file";

type QuotePdfOption = {
  optionNumber: number;
  name: string;
  priceCop: number;
  halfTandaUnits: number;
  breakMinutes: number;
  requiredAdvanceCop: number | null;
  customerConditions: string | null;
  memberCount?: number | null;
  includedServices?: string | null;
};

export type QuotePdfData = {
  quoteNumber: number;
  revisionNumber?: number;
  clientName: string;
  clientPhone: string | null;
  occasion: string;
  eventDate: string;
  startsAt: string | null;
  venue: string;
  address: string | null;
  expiresOn: string | null;
  generalConditions: string | null;
  options: QuotePdfOption[];
  logoBytes?: Uint8Array;
};

const pageWidth = 360;
const margin = 22;
const contentWidth = pageWidth - 2 * margin;
const minimumHeight = 760;
const maximumHeight = 880;
const footerSpace = 46;

const copper = rgb(133 / 255, 72 / 255, 44 / 255);
const ink = rgb(36 / 255, 48 / 255, 57 / 255);
const muted = rgb(88 / 255, 99 / 255, 106 / 255);
const paper = rgb(1, 252 / 255, 247 / 255);
const sand = rgb(245 / 255, 235 / 255, 221 / 255);
const border = rgb(229 / 255, 213 / 255, 198 / 255);
const expiredPaper = rgb(251 / 255, 237 / 255, 230 / 255);
const white = rgb(1, 1, 1);
const dateFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "America/Bogota" });
const timeFormat = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Bogota" });
const graphemes = new Intl.Segmenter("es", { granularity: "grapheme" });

type Row = {
  height: number;
  keepWithNext?: boolean;
  draw: (page: PDFPage, x: number, top: number, width: number) => void;
};
type Card = { fill: RGB; outline?: RGB; padding: number; radius?: number };
type Section = { rows: Row[]; card?: Card; gap?: number };
type Piece = { rows: Row[]; top: number; height: number; card?: Card };
type PageLayout = { pieces: Piece[]; bottom: number };

function wrapText(value: string, font: PDFFont, size: number, width: number) {
  const fits = (line: string) => font.widthOfTextAtSize(line, size) <= width;
  return value.split(/\r\n|\r|\n/u).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (const word of normalizePdfText(paragraph).trim().split(" ")) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      if (fits(word)) {
        line = word;
        continue;
      }
      for (const { segment } of graphemes.segment(word)) {
        if (line && !fits(line + segment)) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
    }
    return [...lines, line];
  });
}

function textRows(value: string, font: PDFFont, size: number, color: RGB, width = contentWidth, keepWithNext = false): Row[] {
  const lines = wrapText(value, font, size, width);
  const baseline = font.heightAtSize(size, { descender: false }) * 0.9;
  return lines.map((line, index) => ({
    height: Math.ceil(size * 1.35),
    keepWithNext: keepWithNext && index === lines.length - 1,
    draw(page, x, top) {
      if (line) page.drawText(line, { x, y: top - baseline, font, size, color });
    },
  }));
}

function gap(height: number): Row {
  return { height, keepWithNext: true, draw() {} };
}

function rule(color = border, height = 13): Row {
  return {
    height, keepWithNext: true,
    draw(page, x, top, width) {
      page.drawLine({ start: { x, y: top - height / 2 }, end: { x: x + width, y: top - height / 2 }, thickness: 0.7, color });
    },
  };
}

function drawCard(page: PDFPage, top: number, height: number, { fill, outline, radius = 12 }: Card) {
  const w = contentWidth;
  const r = radius;
  const h = height;
  page.drawSvgPath(
    `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`,
    { x: margin, y: top, color: fill, borderColor: outline, borderWidth: outline ? 0.7 : 0 },
  );
}

function paginate(sections: Section[]) {
  const limit = maximumHeight - footerSpace;
  const continuedTop = 64;
  const pages: PageLayout[] = [];
  let page: PageLayout = { pieces: [], bottom: margin };
  for (const { rows, card, gap: spacing = 14 } of sections) {
    const padding = card?.padding ?? 0;
    let offset = 0;
    const sectionHeight = rows.reduce((total, row) => total + row.height, 2 * padding);
    if (page.pieces.length && sectionHeight <= limit - continuedTop && page.bottom + spacing + sectionHeight > limit) {
      pages.push(page);
      page = { pieces: [], bottom: continuedTop };
    }
    while (offset < rows.length) {
      const top = page.bottom + (page.pieces.length ? spacing : 0);
      let height = 2 * padding;
      let end = offset;
      while (end < rows.length && top + height + rows[end].height <= limit) {
        height += rows[end].height;
        end++;
      }
      if (end < rows.length) {
        while (end > offset && rows[end - 1].keepWithNext) height -= rows[--end].height;
      }
      if (end > offset) {
        page.pieces.push({ rows: rows.slice(offset, end), top, height, card });
        page.bottom = top + height;
        offset = end;
      }
      if (offset < rows.length) {
        pages.push(page);
        page = { pieces: [], bottom: continuedTop };
      }
    }
  }
  return [...pages, page];
}

function dateLabel(date: string) {
  return dateFormat.format(new Date(`${date}T12:00:00-05:00`));
}

export async function generateQuotePdf(data: QuotePdfData, asOf = new Date()) {
  const document = await PDFDocument.create({ updateMetadata: false });
  const quoteCode = `COT-${String(data.quoteNumber).padStart(6, "0")}${data.revisionNumber ? ` · R${data.revisionNumber}` : ""}`;
  const expired = isPastBogotaDate(data.expiresOn, asOf);
  document.setTitle(`Cotización ${quoteCode}${expired ? " · Vigencia vencida" : ""}`);
  document.setAuthor("Cristian Santiago Music");
  document.setCreator("MusicalPay");
  const [regular, bold] = await embedPdfFonts(document);
  validatePdfText([
    ["cliente", data.clientName, bold], ["telefono", data.clientPhone, regular], ["evento", data.occasion, bold],
    ["lugar", data.venue, bold], ["direccion", data.address, bold], ["condiciones", data.generalConditions, regular],
    ...data.options.flatMap((option) => [
      ["propuesta", option.name, bold], ["servicios", option.includedServices, regular],
      ["condicionesPropuesta", option.customerConditions, regular],
    ] as const),
  ]);
  const logo = data.logoBytes ? await document.embedPng(data.logoBytes) : null;
  const logoSize = logo?.scaleToFit(52, 52);
  const multipleOptions = data.options.length > 1;
  const cardPadding = 18;
  const cardWidth = contentWidth - 2 * cardPadding;
  const label = (value: string, width = contentWidth, color = copper) => textRows(value, bold, 9.5, color, width, true);
  const amount = (value: number) => normalizePdfText(formatCop(value));
  const field = (name: string, value: string) => [
    ...label(name, cardWidth, muted),
    ...textRows(value, bold, 13, ink, cardWidth),
  ];
  const sections: Section[] = [
    {
      rows: [{
        height: 54,
        draw(page, x, top, width) {
          const brandX = logoSize ? x + 60 : x;
          if (logo && logoSize) page.drawImage(logo, {
            x: x + (52 - logoSize.width) / 2, y: top - (52 + logoSize.height) / 2, ...logoSize,
          });
          page.drawText("CRISTIAN SANTIAGO", { x: brandX, y: top - 15, font: bold, size: 11.5, color: ink });
          page.drawText("MUSIC", { x: brandX, y: top - 29, font: bold, size: 10, color: copper });
          page.drawText(quoteCode, { x: x + width - bold.widthOfTextAtSize(quoteCode, 9), y: top - 21, font: bold, size: 9, color: muted });
        },
      }, rule(border, 16)],
    },
    {
      gap: 2,
      rows: [
        ...textRows("Cotización musical", bold, 22, ink, contentWidth, true), gap(8),
        ...label("PREPARADA PARA"), ...textRows(data.clientName, bold, 16, ink),
        ...(data.clientPhone?.trim() ? textRows(data.clientPhone, regular, 12, muted) : []),
      ],
    },
  ];

  for (const option of data.options) {
    const advance = option.requiredAdvanceCop;
    const advanceLabel = advance ? "Anticipo solicitado" : "Sin anticipo obligatorio";
    const price = amount(option.priceCop);
    sections.push({
      card: { fill: copper, padding: cardPadding },
      rows: [
        ...(multipleOptions ? label(`OPCIÓN ${option.optionNumber}`, cardWidth, white) : []),
        ...label("VALOR TOTAL", cardWidth, white), gap(2),
        ...textRows(price, bold, 32, white, cardWidth),
        rule(rgb(0.76, 0.57, 0.49), 13),
        {
          height: 18,
          draw(page, x, top, width) {
            page.drawText(advanceLabel, { x, y: top - 12, font: regular, size: 12, color: white });
            if (advance) {
              const value = amount(advance);
              page.drawText(value, { x: x + width - bold.widthOfTextAtSize(value, 13), y: top - 12, font: bold, size: 13, color: white });
            }
          },
        },
      ],
    });
  }

  sections.push({
    card: { fill: white, outline: border, padding: cardPadding },
    rows: [
      ...label("DATOS DEL EVENTO", cardWidth), gap(8),
      ...textRows(data.occasion, bold, 15, ink, cardWidth),
      rule(border, 15),
      ...field("FECHA", dateLabel(data.eventDate)), gap(3),
      ...field("HORA", data.startsAt ? timeFormat.format(new Date(data.startsAt)) : "Por acordar"), gap(3),
      ...field("LUGAR", data.venue),
      ...(data.address?.trim() ? textRows(data.address, regular, 12, muted, cardWidth) : []),
    ],
  });

  for (const option of data.options) {
    sections.push({
      card: { fill: sand, padding: cardPadding },
      rows: [
        ...(multipleOptions ? label(`OPCIÓN ${option.optionNumber}`, cardWidth) : []),
        ...textRows(option.name, bold, 12, copper, cardWidth, true), gap(5),
        ...(option.memberCount ? textRows(`${option.memberCount} ${option.memberCount === 1 ? "integrante" : "integrantes"}`, bold, 15, ink, cardWidth) : []),
        ...textRows(describeQuoteDuration(option.halfTandaUnits, option.breakMinutes), regular, 12, muted, cardWidth),
        ...(option.includedServices?.trim() ? [gap(5), ...label("INCLUYE", cardWidth), ...textRows(option.includedServices, regular, 12, ink, cardWidth)] : []),
        ...(option.customerConditions?.trim() ? [gap(6), ...label("CONDICIONES DE LA PROPUESTA", cardWidth), ...textRows(option.customerConditions, regular, 12, ink, cardWidth)] : []),
      ],
    });
  }
  if (data.generalConditions?.trim()) sections.push({
    card: { fill: sand, padding: cardPadding },
    rows: [...label("CONDICIONES GENERALES", cardWidth), gap(4), ...textRows(data.generalConditions, regular, 12, ink, cardWidth)],
  });

  const validity = data.expiresOn
    ? `${expired ? "Registrada hasta el" : "Válida hasta el"} ${dateLabel(data.expiresOn)}`
    : "Sin fecha de vigencia registrada";
  const validityWidth = contentWidth - 28;
  sections.push({
    card: { fill: expired ? expiredPaper : white, outline: expired ? undefined : border, padding: 14, radius: 10 },
    rows: [
      ...textRows(expired ? "Vigencia vencida" : "Vigencia", bold, 12, copper, validityWidth, true), gap(3),
      ...textRows(validity, regular, 12, ink, validityWidth),
    ],
  });

  const pages = paginate(sections);
  for (const [index, layout] of pages.entries()) {
    const height = Math.max(minimumHeight, layout.bottom + footerSpace);
    const page = document.addPage([pageWidth, height]);
    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height, color: paper });
    page.drawRectangle({ x: 0, y: height - 5, width: pageWidth, height: 5, color: copper });
    if (index > 0) {
      page.drawText(expired ? "Vigencia vencida" : "Cotización musical · Continuación", { x: margin, y: height - 34, font: bold, size: 10, color: expired ? copper : ink });
      page.drawText(quoteCode, { x: pageWidth - margin - bold.widthOfTextAtSize(quoteCode, 9), y: height - 34, font: bold, size: 9, color: muted });
      rule().draw(page, margin, height - 44, contentWidth);
    }
    for (const piece of layout.pieces) {
      const padding = piece.card?.padding ?? 0;
      if (piece.card) drawCard(page, height - piece.top, piece.height, piece.card);
      let top = height - piece.top - padding;
      for (const row of piece.rows) {
        row.draw(page, margin + padding, top, contentWidth - 2 * padding);
        top -= row.height;
      }
    }
    if (expired && index === 0 && pages.length > 1) {
      page.drawText("Vigencia vencida", { x: margin, y: 38, font: bold, size: 9, color: copper });
    }
    rule(border, 0).draw(page, margin, 33, contentWidth);
    page.drawText("Cristian Santiago Music · Gestionado con MusicalPay", { x: margin, y: 16, font: regular, size: 9, color: muted });
  }
  return document.save();
}
