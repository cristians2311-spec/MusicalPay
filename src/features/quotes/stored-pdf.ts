import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { OwnerContext } from "@/lib/auth/owner-context";
import { getSupabaseConfig } from "@/lib/env";
import { logOperationalFailure } from "@/lib/operational-log";
import type { createClient } from "@/lib/supabase/server";
import { generateQuotePdf, type QuotePdfData } from "./pdf";

type Database = Awaited<ReturnType<typeof createClient>>;
type IssuedQuote = { issued: true; storagePath: string };
type PreparedQuote = IssuedQuote | { issued: false; pdf: QuotePdfData; sourceSha256: string };

const bucket = "issued-documents";
const maxPdfBytes = 10 * 1024 * 1024;
const hashPattern = /^[0-9a-f]{64}$/;
const attemptFilename = /^-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;
const signature = Buffer.from("%PDF-");

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function objectStem(bandId: number, revisionId: number, fileHash: string) {
  return `${bandId}/cotizaciones/${revisionId}/${fileHash}`;
}

export function isQuoteIssuancePaused() {
  return process.env.QUOTE_PDF_ISSUANCE_PAUSED === "true";
}

export function createQuoteIssuanceClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secretKey?.startsWith("sb_secret_")) throw new Error("Falta la clave de emisión privada.");
  const { supabaseUrl } = getSupabaseConfig();
  return createSupabaseClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function validatePdf(bytes: Buffer) {
  if (bytes.length <= signature.length || bytes.length > maxPdfBytes || !bytes.subarray(0, signature.length).equals(signature)) {
    throw new Error("El archivo no es un PDF válido.");
  }
}

export async function renderQuotePdf(data: QuotePdfData, asOf?: Date) {
  const logoBytes = await readFile(path.join(process.cwd(), "public", "brand", "cristian-santiago-music-pdf.png"));
  const bytes = Buffer.from(await generateQuotePdf({ ...data, logoBytes }, asOf));
  validatePdf(bytes);
  return bytes;
}

async function downloadVerifiedPdf(db: Database, key: string, size: number, hash: string) {
  if (!Number.isSafeInteger(size) || size <= signature.length || size > maxPdfBytes) {
    throw new Error("El tamaño registrado del PDF no es válido.");
  }
  const { data, error } = await db.storage.from(bucket).download(key, {}, { cache: "no-store" });
  if (error || !data || data.size !== size || data.type.split(";")[0] !== "application/pdf") {
    throw new Error("No se pudo recuperar el PDF guardado.");
  }
  const bytes = Buffer.from(await data.arrayBuffer());
  validatePdf(bytes);
  if (sha256(bytes) !== hash) throw new Error("El PDF guardado no coincide con la revisión emitida.");
  return bytes;
}

async function discardUnlinkedUpload(db: Database, key: string) {
  try {
    const { error } = await db.storage.from(bucket).remove([key]);
    if (!error) return;
  } catch {
    // Se puede conciliar durante la próxima ventana de mantenimiento.
  }
  logOperationalFailure("quote_issuance", "orphan_cleanup_pending");
}

export async function issueStoredQuote(db: Database, owner: OwnerContext, quoteId: number, revisionId: number) {
  const selection = { requested_actor: owner.userId, requested_quote_id: quoteId, requested_revision_id: revisionId };
  const { data, error } = await db.rpc("prepare_quote_issue", selection);
  if (error || !data) throw error ?? new Error("La revisión no está disponible.");
  const source = data as PreparedQuote;
  if (source.issued) return;

  const bytes = await renderQuotePdf(source.pdf);
  const hash = sha256(bytes);
  const attempt = randomUUID();
  const key = `${objectStem(owner.bandId, revisionId, hash)}-${attempt}.pdf`;
  const { error: uploadError } = await db.storage.from(bucket).upload(key, bytes, { contentType: "application/pdf", upsert: false });
  if (uploadError) {
    // Un fallo de red puede haber ocultado una carga que sí se guardó.
    try {
      await downloadVerifiedPdf(db, key, bytes.length, hash);
    } catch (cause) {
      await discardUnlinkedUpload(db, key);
      throw cause;
    }
  }

  const finished = await db.rpc("finish_quote_issue", {
    ...selection, expected_source_sha256: source.sourceSha256, file_sha256: hash, file_size_bytes: bytes.length, upload_attempt: attempt,
  });
  if (finished.error || !finished.data) {
    // Solo se elimina de inmediato si PostgreSQL confirma que revirtió el intento.
    if (finished.error && ["22023", "23514", "42501"].includes(finished.error.code)) await discardUnlinkedUpload(db, key);
    else logOperationalFailure("quote_issuance", "finalization_unconfirmed");
    throw finished.error ?? new Error("El PDF todavía no está vinculado.");
  }
  const result = finished.data as IssuedQuote;
  if (!result.issued || typeof result.storagePath !== "string") throw new Error("No se pudo confirmar el archivo emitido.");
  if (result.storagePath !== key) await discardUnlinkedUpload(db, key);
}

export async function readStoredQuotePdf(db: Database, bandId: number, revisionId: number, documentId: number) {
  const { data, error } = await db.from("documents").select("storage_bucket,storage_path,mime_type,size_bytes,sha256,quote_source_sha256")
    .eq("band_id", bandId).eq("id", documentId).eq("quote_revision_id", revisionId).eq("document_type", "issued_quote")
    .is("removed_at", null).maybeSingle();
  if (error || !data || data.storage_bucket !== bucket || data.mime_type !== "application/pdf" ||
    typeof data.sha256 !== "string" || !hashPattern.test(data.sha256)) {
    throw new Error("El PDF guardado no está disponible.");
  }
  const stem = objectStem(bandId, revisionId, data.sha256);
  const isLegacyPdf = data.storage_path === `${stem}.pdf`;
  if (!data.storage_path.startsWith(stem) || (!isLegacyPdf &&
    (!attemptFilename.test(data.storage_path.slice(stem.length)) || !hashPattern.test(data.quote_source_sha256 ?? "")))) {
    throw new Error("La ruta del PDF guardado no coincide con la revisión.");
  }
  return downloadVerifiedPdf(db, data.storage_path, Number(data.size_bytes), data.sha256);
}
