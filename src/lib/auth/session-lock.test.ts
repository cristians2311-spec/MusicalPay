import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idleMs, lockCookieOptions, makeSessionLock, maxSessionMs, readSessionLock, sealSessionValue, sessionLockStatus } from "./session-lock";

const fixed = 1_800_000_000_000;
const token = (sid: string) => `jwt.${Buffer.from(JSON.stringify({ session_id: sid })).toString("base64url")}.signature`;

describe("sesión recordada y bloqueo", () => {
  beforeEach(() => {
    vi.stubEnv("MUSICALPAY_SESSION_SECRET", "session-secret-for-tests-with-at-least-32-characters");
    vi.spyOn(Date, "now").mockReturnValue(fixed);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("detecta el bloqueo a los diez minutos y vence a los siete días", () => {
    const lock = makeSessionLock(token("session-a"), "owner", true)!;
    expect(sessionLockStatus(lock, "session-a", "owner", fixed + idleMs - 1)).toBe("active");
    expect(sessionLockStatus(lock, "session-a", "owner", fixed + idleMs)).toBe("locked");
    expect(sessionLockStatus(lock, "session-a", "owner", fixed + maxSessionMs)).toBe("expired");
    expect(lockCookieOptions(lock)).toEqual(expect.objectContaining({ expires: new Date(fixed + maxSessionMs) }));
    expect(lockCookieOptions(makeSessionLock(token("session-a"), "owner", false)!)).not.toHaveProperty("expires");
  });

  it("conserva el vencimiento original al desbloquear con una sesión nueva", () => {
    const original = makeSessionLock(token("session-a"), "owner", true)!;
    vi.spyOn(Date, "now").mockReturnValue(fixed + idleMs);
    const resumed = makeSessionLock(token("session-b"), "owner", false, original)!;
    expect(resumed).toMatchObject({ remembered: true, lastActive: fixed + idleMs, expires: original.expires });
    expect(sessionLockStatus(resumed, "session-a", "owner")).toBe("expired");
    expect(sessionLockStatus(resumed, "session-b", "another-user")).toBe("expired");
    expect(sessionLockStatus(resumed, "session-b", "owner")).toBe("active");
  });

  it("rechaza manipulación del plazo y firmas reutilizadas con otro propósito", () => {
    const lock = makeSessionLock(token("session-a"), "owner", true)!;
    const signed = sealSessionValue(lock, "session")!;
    const tampered = Buffer.from(JSON.stringify({ ...lock, expires: lock.expires * 2 })).toString("base64url");
    expect(readSessionLock(signed)).toEqual(lock);
    expect(readSessionLock(`${tampered}.${signed.split(".")[1]}`)).toBeNull();
    expect(readSessionLock(sealSessionValue(lock, "another-purpose")!)).toBeNull();
  });
});
