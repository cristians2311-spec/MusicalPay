import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFFont } from "pdf-lib";

const fieldLabels = {
  cliente: "nombre del cliente", telefono: "teléfono del cliente", evento: "nombre del evento",
  lugar: "lugar", direccion: "dirección", condiciones: "condiciones generales",
  propuesta: "nombre de la propuesta", servicios: "servicios incluidos", condicionesPropuesta: "condiciones de la propuesta",
  musico: "nombre del músico", presentacion: "nombre de la presentación",
} as const;

export type PdfTextField = keyof typeof fieldLabels;

export class PdfTextError extends Error {
  constructor(readonly field: PdfTextField) {
    super(pdfTextErrorMessage(field));
  }
}

export function pdfTextErrorMessage(field?: string) {
  const label = field && Object.hasOwn(fieldLabels, field) ? fieldLabels[field as PdfTextField] : null;
  return label
    ? `El campo «${label}» contiene caracteres que la fuente del PDF no puede representar. Revisa el texto y vuelve a intentarlo.`
    : "El documento contiene caracteres que la fuente del PDF no puede representar. Revisa el texto y vuelve a intentarlo.";
}

export function normalizePdfText(value: string) {
  return value.normalize("NFC").replace(/\s+/gu, " ");
}

export function validatePdfText(fields: readonly (readonly [PdfTextField, string | null | undefined, PDFFont])[]) {
  const characterSets = new Map<PDFFont, Set<number>>();
  for (const [field, value, font] of fields) {
    if (!value) continue;
    let characters = characterSets.get(font);
    if (!characters) {
      characters = new Set(font.getCharacterSet());
      characterSets.set(font, characters);
    }
    for (const character of normalizePdfText(value)) {
      if (!characters.has(character.codePointAt(0)!)) throw new PdfTextError(field);
    }
  }
}

let fontBytes: Promise<[Buffer, Buffer]> | undefined;

export async function embedPdfFonts(document: PDFDocument) {
  fontBytes ??= Promise.all([
    readFile(path.join(process.cwd(), "src", "app", "fonts", "noto-sans-regular.ttf")),
    readFile(path.join(process.cwd(), "src", "app", "fonts", "noto-sans-bold.ttf")),
  ]).catch((error: unknown) => {
    fontBytes = undefined;
    throw error;
  });
  const [regular, bold] = await fontBytes;
  document.registerFontkit(fontkit);
  return Promise.all([document.embedFont(regular, { subset: true }), document.embedFont(bold, { subset: true })]);
}
