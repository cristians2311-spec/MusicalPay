export type OAuthFailureReason = "network" | "cancelled" | "missing_code" | "exchange_failed" | "owner_profile";

export function getOAuthErrorMessage(error?: string, reason?: string) {
  if (error === "logout") return "No fue posible cerrar la sesión. Inténtalo de nuevo.";
  if (error !== "oauth") return null;

  switch (reason) {
    case "network":
      return "MusicalPay no pudo comunicarse con el servicio de acceso. Espera un momento e intenta de nuevo con Google.";
    case "cancelled":
      return "Se canceló el acceso con Google. Puedes volver a intentarlo.";
    case "owner_profile":
      return "La cuenta de Google se verificó. Falta vincularla a un propietario activo de MusicalPay.";
    default:
      return "No fue posible completar el acceso. Vuelve a iniciar el proceso desde esta página.";
  }
}
