"use client";

import { useEffect, useState, type ReactNode } from "react";
import { activityPath, idleMs, lockPath } from "@/lib/auth/session-policy";

export function SessionIdleGuard({ deadline, sessionScope, children }: {
  deadline: number;
  sessionScope: string;
  children: ReactNode;
}) {
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    let endsAt = deadline;
    let lastCheck = deadline - idleMs;
    let sending = false;
    let stopped = false;
    let timer: number;
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(`musicalpay-session-${sessionScope}`) : null;

    function goToLock() {
      if (stopped) return;
      stopped = true;
      setLocked(true);
      window.location.replace(lockPath);
    }

    function schedule() {
      window.clearTimeout(timer);
      if (endsAt <= Date.now()) goToLock();
      else timer = window.setTimeout(schedule, endsAt - Date.now());
    }

    async function activity(event: Event) {
      if (!event.isTrusted || stopped || document.visibilityState !== "visible") return;
      if (Date.now() >= endsAt) { goToLock(); return; }
      if (sending || Date.now() - lastCheck < 30_000) return;
      sending = true;
      lastCheck = Date.now();
      try {
        const reply = await fetch(activityPath, { method: "POST", cache: "no-store" });
        if (stopped) return;
        if (reply.status === 401 || reply.status === 423) { goToLock(); return; }
        if (reply.ok) {
          const payload: { deadline?: number } = await reply.json();
          if (!stopped && typeof payload.deadline === "number" && payload.deadline > endsAt) {
            endsAt = payload.deadline;
            channel?.postMessage(endsAt);
            schedule();
          }
        }
      } catch {
        // The server deadline still applies if the browser loses its connection.
      } finally {
        sending = false;
      }
    }

    if (channel) {
      channel.onmessage = ({ data }) => {
        if (!stopped && typeof data === "number" && data > endsAt && data <= Date.now() + idleMs) {
          endsAt = data;
          schedule();
        }
      };
    }
    const events = ["pointerdown", "keydown", "touchstart", "wheel"] as const;
    events.forEach((event) => window.addEventListener(event, activity, { passive: true }));
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("pageshow", schedule);
    schedule();

    return () => {
      stopped = true;
      channel?.close();
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, activity));
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("pageshow", schedule);
    };
  }, [deadline, sessionScope]);

  return locked
    ? <main className="centered-page"><a className="primary-button" href={lockPath}>Desbloquear MusicalPay</a></main>
    : children;
}
