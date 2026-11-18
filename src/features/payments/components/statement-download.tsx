"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { downloadPdfBlob, fetchPrivatePdf, PrivatePdfError } from "@/lib/private-pdf";

export function StatementDownload({ memberId, version }: { memberId: number; version: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<"download" | "share" | null>(null);
  const [message, setMessage] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [prepared, setPrepared] = useState<{ url: string; file: File } | null>(null);
  const pdfUrl = `/api/pagos/${memberId}/pdf?version=${version}`;
  const shareFile = prepared?.url === pdfUrl ? prepared.file : null;
  const filename = `Estado-de-cuenta-${memberId}.pdf`;

  async function handlePdf(action: "download" | "share") {
    setPending(action);
    setMessage("");
    setSessionExpired(false);
    try {
      if (action === "share" && shareFile && navigator.share) {
        setPrepared(null);
        try {
          await navigator.share({ files: [shareFile], title: "Estado de cuenta de MusicalPay" });
          setMessage("Estado de cuenta compartido.");
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            setMessage("No se compartió el estado de cuenta.");
          } else {
            downloadPdfBlob(shareFile, filename);
            setMessage("El navegador no pudo compartir el archivo. Se descargó el PDF para que puedas enviarlo.");
          }
        }
        return;
      }
      const blob = await fetchPrivatePdf(pdfUrl);
      if (action === "share" && typeof navigator.share === "function") {
        const files = [new File([blob], filename, { type: "application/pdf" })];
        if (!navigator.canShare || navigator.canShare({ files })) {
          setPrepared({ url: pdfUrl, file: files[0] });
          setMessage("PDF listo. Pulsa Abrir menú de compartir.");
          return;
        }
      }
      downloadPdfBlob(blob, filename);
      setMessage(action === "share" ? "El navegador no pudo compartir el archivo. Se descargó el PDF para que puedas enviarlo." : "La descarga del estado de cuenta comenzó.");
    } catch (error) {
      if (error instanceof PrivatePdfError && error.status === 409) {
        setMessage("El estado de cuenta cambió. Revisa las cifras actualizadas y vuelve a intentarlo.");
        router.refresh();
      } else if (error instanceof PrivatePdfError && error.status === 401) {
        setSessionExpired(true);
        setMessage("Vuelve a iniciar sesión con la cuenta autorizada para abrir el estado de cuenta.");
      } else if (error instanceof PrivatePdfError && error.status === 422) {
        setMessage(error.message);
      } else {
        setMessage(action === "share" ? "No se pudo compartir el estado de cuenta. Puedes intentar descargarlo." : "No se pudo descargar el estado de cuenta. Inténtalo de nuevo.");
      }
    } finally {
      setPending(null);
    }
  }

  return <div className="payment-statement-download">
    <div className="payment-statement-document-buttons" aria-busy={pending !== null}>
      <button className="secondary-button" type="button" disabled={pending !== null} onClick={() => handlePdf("download")}><Icon name="file" size={18} />{pending === "download" ? "Preparando PDF…" : "Descargar estado de cuenta"}</button>
      <button className="secondary-button" type="button" disabled={pending !== null} onClick={() => handlePdf("share")}><Icon name="share" size={18} />{pending === "share" ? "Preparando PDF…" : shareFile ? "Abrir menú de compartir" : "Compartir estado de cuenta"}</button>
    </div>
    {message ? <p role="status" className="field-help">{message} {sessionExpired ? <Link className="text-link" href="/iniciar-sesion">Iniciar sesión</Link> : null}</p> : null}
  </div>;
}
