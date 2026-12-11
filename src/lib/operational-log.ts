import "server-only";

export function logOperationalFailure(
  event: "oauth_callback" | "password_sign_in" | "password_change" | "recovery_codes" | "sign_out" | "quote_issuance" | "member_payment" | "payment_method" | "request_error",
  reason: string,
) {
  console.error(JSON.stringify({
    app: "musicalpay",
    level: "error",
    event,
    reason,
  }));
}
