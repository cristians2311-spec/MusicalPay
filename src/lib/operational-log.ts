import "server-only";

export function logOperationalFailure(
  event: "oauth_callback" | "sign_out" | "quote_issuance" | "member_payment" | "payment_method" | "request_error",
  reason: string,
) {
  console.error(JSON.stringify({
    app: "musicalpay",
    level: "error",
    event,
    reason,
  }));
}
