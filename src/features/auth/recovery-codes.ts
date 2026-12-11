import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";
import { hasSupabaseConfig } from "@/lib/env";
import { logOperationalFailure } from "@/lib/operational-log";
import { createIsolatedAuthClient } from "./isolated-auth-client";

export function createRecoveryCodesAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  return hasSupabaseConfig() && key?.startsWith("sb_secret_") ? createIsolatedAuthClient(key, 8000) : null;
}

export function generateRecoveryCodes() {
  return Array.from({ length: 5 }, () =>
    randomBytes(16).toString("hex").toUpperCase().match(/.{4}/g)!.join("-"));
}

export function hashRecoveryCode(input: unknown) {
  if (typeof input !== "string" || input.length > 64) return null;
  const normalized = input.replace(/[\s-]/g, "").toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(normalized)) return null;
  return createHash("sha256").update(normalized).digest("hex");
}

export async function countRecoveryCodes(ownerId: string) {
  const admin = createRecoveryCodesAdmin();
  const email = getAuthorizedOwnerEmail();
  if (!admin || !email) return null;
  const { data, error } = await admin.rpc("count_password_recovery_codes", { p_email: email, p_owner_id: ownerId });
  if (error || typeof data !== "number") {
    logOperationalFailure("recovery_codes", "count");
    return null;
  }
  return data;
}
