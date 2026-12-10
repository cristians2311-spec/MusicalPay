import { createHmac, timingSafeEqual } from "node:crypto";
import type { CookieOptions } from "@supabase/ssr";
import { z } from "zod";
import { idleMs } from "./session-policy";

export { idleMs, lockPath } from "./session-policy";
export const sessionLockCookie = "musicalpay-session";
export const maxSessionMs = 7 * 24 * 60 * 60_000;

const sessionSchema = z.object({
  sid: z.string().min(1),
  userId: z.string().min(1),
  expires: z.number().int().positive(),
  lastActive: z.number().int().positive(),
  remembered: z.boolean(),
});

export type SessionLock = z.infer<typeof sessionSchema>;

function sessionSignature(value: string, purpose: string) {
  const dedicated = process.env.MUSICALPAY_SESSION_SECRET?.trim();
  const fallback = process.env.SUPABASE_SECRET_KEY?.trim();
  const key = dedicated && dedicated.length >= 32 ? dedicated : fallback?.startsWith("sb_secret_") ? fallback : null;
  return key ? createHmac("sha256", key).update(`musicalpay:${purpose}:${value}`).digest() : null;
}

export function sealSessionValue(payload: object, purpose: string) {
  const value = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = sessionSignature(value, purpose);
  return signature ? `${value}.${signature.toString("base64url")}` : null;
}

function readSessionValue(cookie: string | undefined, purpose: string): unknown {
  if (!cookie || cookie.length > 2048) return null;
  const [value, signature, extra] = cookie.split(".");
  if (!value || !signature || extra !== undefined || !/^[a-zA-Z0-9_-]{43}$/.test(signature)) return null;
  const expected = sessionSignature(value, purpose);
  const supplied = Buffer.from(signature, "base64url");
  if (!expected || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function readSessionLock(cookie: string | undefined) {
  return sessionSchema.safeParse(readSessionValue(cookie, "session")).data ?? null;
}

export function sessionId(accessToken: string | undefined): string | null {
  // This value binds the lock to a session returned by Supabase. It does not authenticate the user.
  try {
    const payload = accessToken?.split(".")[1];
    if (!payload) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof claims?.session_id === "string" ? claims.session_id : null;
  } catch {
    return null;
  }
}

export function sessionLockStatus(lock: SessionLock | null, sid: string | null, userId: string, now = Date.now()) {
  if (!lock || !sid || lock.sid !== sid || lock.userId !== userId || now >= lock.expires) return "expired";
  if (now >= lock.lastActive + idleMs) return "locked";
  return "active";
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;

export function lockCookieOptions(lock: SessionLock) {
  return lock.remembered ? { ...sessionCookieOptions, expires: new Date(lock.expires) } : sessionCookieOptions;
}

export function supabaseCookieOptions(options: CookieOptions, persist: boolean, expires?: number) {
  if (options.maxAge === 0) return { ...options, ...sessionCookieOptions };
  const maxAge = Math.max(1, Math.floor((expires ? expires - Date.now() : maxSessionMs) / 1000));
  return { ...options, ...sessionCookieOptions, expires: undefined, maxAge: persist ? maxAge : undefined };
}

export function makeSessionLock(accessToken: string | undefined, userId: string, remembered: boolean, prior?: SessionLock | null) {
  const sid = sessionId(accessToken);
  if (!sid) return null;
  const now = Date.now();
  const current = prior && prior.userId === userId && prior.expires > now ? prior : null;
  return {
    sid, userId, remembered: current?.remembered ?? remembered,
    expires: current?.expires ?? now + maxSessionMs,
    lastActive: now,
  } satisfies SessionLock;
}
