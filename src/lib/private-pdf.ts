export class PrivatePdfError extends Error {
  constructor(readonly status: number, message = "El PDF no está disponible.") {
    super(message);
  }
}

export async function fetchPrivatePdf(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  if (response.status === 401 || response.status === 403 ||
    (response.redirected && new URL(response.url).pathname === "/iniciar-sesion")) {
    throw new PrivatePdfError(401);
  }
  if (!response.ok) throw new PrivatePdfError(response.status, response.status === 422 ? await response.text() : undefined);
  if (response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/pdf") {
    throw new PrivatePdfError(502);
  }
  const blob = await response.blob();
  if (await blob.slice(0, 5).text() !== "%PDF-") throw new PrivatePdfError(502);
  return blob;
}

export function downloadPdfBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
