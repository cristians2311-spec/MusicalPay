"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";

export function StatementDownload({ memberId, version }: { memberId: number; version: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function download() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/pagos/${memberId}/pdf?version=${version}`, { cache: "no-store" });
      if (response.status === 409) {
        setMessage("El estado de cuenta cambió. Revisa las cifras actualizadas y vuelve a descargar.");
        router.refresh();
        return;
      }
      if (!response.ok) throw new Error("pdf");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `Estado-de-cuenta-${memberId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("La descarga del estado de cuenta comenzó.");
    } catch {
      setMessage("No se pudo descargar el estado de cuenta. Inténtalo de nuevo.");
    } finally {
      setPending(false);
    }
  }

  return <div className="payment-statement-download">
    <button className="secondary-button" type="button" aria-busy={pending} disabled={pending} onClick={download}><Icon name="file" size={18} />{pending ? "Preparando PDF…" : "Descargar estado de cuenta"}</button>
    {message ? <p role="status" className="field-help">{message}</p> : null}
  </div>;
}
