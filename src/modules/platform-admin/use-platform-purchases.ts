import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  playWorkspaceSound,
  prepareWorkspaceSound,
} from "@/shared/hooks/use-workspace-sound";
import { adminPurchases } from "@/modules/plans/commerce-api";

export function usePlatformPurchases(userId: string, enabled: boolean) {
  const query = useQuery({
    queryKey: ["platform-commerce-purchases", userId],
    queryFn: adminPurchases,
    enabled,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const queued = useRef(false);
  const cursor = useRef({ userId, lastSeen: 0 });
  useEffect(() => {
    if (!enabled || !query.data) return;
    const key = `cashgo-payment-notices:${userId}`;
    const latest = Math.max(
      0,
      ...query.data.pending.map((item) => item.id),
      ...query.data.recent.map((item) => item.id),
    );
    if (cursor.current.userId !== userId)
      cursor.current = { userId, lastSeen: 0 };
    let seen = cursor.current.lastSeen;
    try {
      seen = Math.max(seen, Number(localStorage.getItem(key) ?? "0") || 0);
    } catch {
      /* use current session */
    }
    cursor.current.lastSeen = Math.max(latest, seen);
    if (query.data.pending.some((item) => item.id > seen)) {
      queued.current = true;
      try {
        localStorage.setItem(key, String(Math.max(latest, seen)));
      } catch {
        /* use current session */
      }
      if (navigator.userActivation?.hasBeenActive) {
        playWorkspaceSound("notification");
        queued.current = false;
      }
    }
  }, [enabled, query.data, userId]);
  useEffect(() => {
    const activate = () => {
      prepareWorkspaceSound();
      if (!queued.current) return;
      playWorkspaceSound("notification");
      queued.current = false;
    };
    window.addEventListener("pointerdown", activate);
    window.addEventListener("keydown", activate);
    return () => {
      window.removeEventListener("pointerdown", activate);
      window.removeEventListener("keydown", activate);
    };
  }, []);
  return query;
}
