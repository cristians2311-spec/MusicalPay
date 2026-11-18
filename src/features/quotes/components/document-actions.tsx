"use client";

import Link from "next/link";
import { useState } from "react";
import { downloadPdfBlob, fetchPrivatePdf, PrivatePdfError } from "@/lib/private-pdf";

export function DocumentActions({ quoteId, quoteNumber, title, revisionNumber, showPreview }: { quoteId: number; quoteNumber: number; title: string; revisionNumber?: number; showPreview?: boolean }) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<"download" | "share" | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [prepared, setPrepared] = useState<{ url: string; file: File } | null>(null);
  const pdfUrl = `/api/cotizaciones/${quoteId}/pdf${revisionNumber ? `?revision=${revisionNumber}` : ""}`;
  const filename = `Cotizacion-COT-${String(quoteNumber).padStart(6, "0")}${revisionNumber ? `-R${revisionNumber}` : ""}.pdf`;
  const preparedFile = prepared?.url === pdfUrl && prepared.file.name === filename ? prepared.file : null;

  async function handlePdf(action: "download" | "share") {
    setPending(action);
    setSessionExpired(false);
    setMessage("");
    try {
      if (action === "share" && preparedFile && typeof navigator.share === "function") {
        try {
          await navigator.share({ files: [preparedFile], title, text: "Cotización de Cristian Santiago Music" });
          setPrepared(null);
          setMessage("Documento compartido.");
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            setMessage("No se compartió el archivo.");
            return;
          }
          if (!(error instanceof TypeError) && !(error instanceof DOMException && error.name === "NotAllowedError")) throw error;
        }
      }

      const blob = preparedFile ?? await fetchPrivatePdf(pdfUrl);
      if (action === "share" && !preparedFile && typeof navigator.share === "function") {
        const file = new File([blob], filename, { type: "application/pdf" });
        if (typeof navigator.canShare !== "function" || navigator.canShare({ files: [file] })) {
          setPrepared({ url: pdfUrl, file });
          setMessage("El PDF está listo. Abre el menú para elegir cómo compartirlo.");
          return;
        }
      }
      downloadPdfBlob(blob, filename);
      setPrepared(null);
      setMessage(action === "share" ? "El navegador no pudo compartir el archivo. Se descargó el PDF para que puedas enviarlo." : "La descarga del PDF comenzó.");
    } catch (error) {
      if (error instanceof PrivatePdfError && error.status === 401) {
        setSessionExpired(true);
        setMessage("Vuelve a iniciar sesión con la cuenta autorizada para abrir la cotización.");
      } else if (error instanceof PrivatePdfError && error.status === 422) {
        setMessage(error.message);
      } else {
        setMessage("No fue posible preparar el PDF. Inténtalo de nuevo.");
      }
    } finally {
      setPending(null);
    }
  }
  const previewUrl = `${pdfUrl}${revisionNumber ? "&" : "?"}vista=1`;
  return <div aria-busy={pending !== null} className="document-actions">
    <Link className="text-link" href={`/cotizaciones/${quoteId}`}>Volver</Link>
    {showPreview ? <a className="text-link" href={previewUrl} target="_blank" rel="noreferrer">Ver PDF emitido</a> : null}
    <button className="secondary-button" disabled={pending !== null} onClick={() => handlePdf("download")} type="button">
      {pending === "download" ? "Preparando…" : "Descargar PDF"}
    </button>
    <button className="primary-button" disabled={pending !== null} onClick={() => handlePdf("share")} type="button">
      {pending === "share" ? "Preparando…" : preparedFile ? "Abrir menú de compartir" : "Compartir PDF"}
    </button>
    {message ? <p className="action-message" role="status">{message} {sessionExpired ? <Link className="text-link" href="/iniciar-sesion">Iniciar sesión</Link> : null}</p> : null}
  </div>;
}
