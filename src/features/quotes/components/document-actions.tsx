"use client";

import Link from "next/link";
import { useState } from "react";

export function DocumentActions({ quoteId, quoteNumber, title, revisionNumber }: { quoteId: number; quoteNumber: number; title: string; revisionNumber?: number }) {
  const [message, setMessage] = useState("");
  const [sharing, setSharing] = useState(false);
  const pdfUrl = `/api/cotizaciones/${quoteId}/pdf${revisionNumber ? `?revision=${revisionNumber}` : ""}`;
  const filename = `Cotizacion-COT-${String(quoteNumber).padStart(6, "0")}${revisionNumber ? `-R${revisionNumber}` : ""}.pdf`;

  function downloadPdf(showConfirmation = true, blob?: Blob) {
    const link = document.createElement("a");
    const objectUrl = blob ? URL.createObjectURL(blob) : null;
    link.href = objectUrl ?? pdfUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    if (showConfirmation) setMessage("La descarga del PDF comenzó.");
  }

  async function shareDocument() {
    setSharing(true);
    setMessage("Preparando el PDF para compartir…");
    try {
      const response = await fetch(pdfUrl);
      if (!response.ok) throw new Error("pdf");
      const blob = await response.blob();
      const file = new File([blob], filename, { type: "application/pdf" });
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        setMessage("Elige una aplicación para enviar el PDF.");
        await navigator.share({ files: [file], title, text: "Cotización de Cristian Santiago Music" });
        setMessage("Documento compartido.");
        return;
      }
      downloadPdf(false, blob);
      setMessage("Este navegador no permite compartir archivos. El PDF fue descargado para que puedas enviarlo.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setMessage("No se compartió el archivo.");
        return;
      }
      setMessage("No fue posible compartir el archivo. Puedes descargarlo y enviarlo manualmente.");
    } finally {
      setSharing(false);
    }
  }
  return <div aria-busy={sharing} className="document-actions"><Link className="text-link" href={`/cotizaciones/${quoteId}`}>Volver</Link><button className="secondary-button" disabled={sharing} onClick={() => downloadPdf()} type="button">Descargar PDF</button><button className="primary-button" disabled={sharing} onClick={shareDocument} type="button">{sharing ? "Preparando…" : "Compartir PDF"}</button>{message ? <p aria-live="polite" className="action-message" role="status">{message}</p> : null}</div>;
}
