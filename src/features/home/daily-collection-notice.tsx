"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui/icon";
import { formatCop } from "@/lib/formatting";
import { claimDailyCollectionAlert } from "./alert-actions";

export function DailyCollectionNotice({ day, eventCount, pendingCop }: { day: string; eventCount: number; pendingCop: number }) {
  const [shown, setShown] = useState(false);
  const claim = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    let mounted = true;

    function showWhenVisible() {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", showWhenVisible);
      claim.current ??= claimDailyCollectionAlert(day);
      void claim.current.then((firstToday) => {
        if (mounted && firstToday) setShown(true);
      }, () => {
        // The pending balances remain available if the reminder request fails.
      });
    }

    document.addEventListener("visibilitychange", showWhenVisible);
    showWhenVisible();
    return () => {
      mounted = false;
      document.removeEventListener("visibilitychange", showWhenVisible);
    };
  }, [day]);

  return (
    <div className="action-message daily-collection-notice" role="status">
      {shown ? <>
        <Icon name="bell" size={22} />
        <p><strong>Cobros pendientes</strong> Quedan {formatCop(pendingCop)} por cobrar de {eventCount} {eventCount === 1 ? "evento realizado" : "eventos realizados"}.</p>
        <Link className="text-link" href="/cobros" prefetch={false}>Ver cobros <Icon name="arrow-right" size={16} /></Link>
      </> : null}
    </div>
  );
}
