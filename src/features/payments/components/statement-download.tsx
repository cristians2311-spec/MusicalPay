"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";

export function StatementDownload({ memberId, version }: { memberId: number; version: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<"download" | "share" | null>(null);
  const [message, setMessage] = useState("");
  const filename = `Estado-de-cuenta-${memberId}.pdf`;

  async function handlePdf(action: "download" | "share") {
    setPending(action);
    setMessage("");
    try {
      const response = await fetch(`/api/pagos/${memberId}/pdf?version=${version}`, { cache: "no-store" });
      if (response.status === 409) {
        setMessage("El estado de cuenta cambió. Revisa las cifras actualizadas y vuelve a intentarlo.");
        router.refresh();
        return;
      }
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/pdf")) throw new Error("pdf");
      const blob = await response.blob();
      if (action === "share" && navigator.share) {
        const files = [new File([blob], filename, { type: "application/pdf" })];
        if (!navigator.canShare || navigator.canShare({ files })) {
          try {
            await navigator.share({ files, title: "Estado de cuenta de MusicalPay" });
            setMessage("Estado de cuenta compartido.");
            return;
          } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") {
              setMessage("No se compartió el estado de cuenta.");
              return;
            }
            // A browser can reject file sharing even when canShare succeeds.
            if (!(error instanceof TypeError) && !(error instanceof DOMException && error.name === "NotAllowedError")) throw error;
          }
        }
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage(action === "share" ? "El navegador no pudo compartir el archivo. Se descargó el PDF para que puedas enviarlo." : "La descarga del estado de cuenta comenzó.");
    } catch {
      setMessage(action === "share" ? "No se pudo compartir el estado de cuenta. Puedes intentar descargarlo." : "No se pudo descargar el estado de cuenta. Inténtalo de nuevo.");
    } finally {
      setPending(null);
    }
  }

  return <div className="payment-statement-download">
    <div className="payment-statement-document-buttons" aria-busy={pending !== null}>
      <button className="secondary-button" type="button" disabled={pending !== null} onClick={() => handlePdf("download")}><Icon name="file" size={18} />{pending === "download" ? "Preparando PDF…" : "Descargar estado de cuenta"}</button>
      <button className="secondary-button" type="button" disabled={pending !== null} onClick={() => handlePdf("share")}><Icon name="share" size={18} />{pending === "share" ? "Preparando PDF…" : "Compartir estado de cuenta"}</button>
    </div>
    {message ? <p role="status" className="field-help">{message}</p> : null}
  </div>;
}
