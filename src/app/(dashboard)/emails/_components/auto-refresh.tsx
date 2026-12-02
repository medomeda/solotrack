"use client";

import { useEffect } from "react";

import { useRouter } from "next/navigation";

/** Recharge les données du serveur à intervalle régulier (suivi d'un envoi en cours), sans quitter la page. */
export function AutoRefresh({ everyMs, isActive }: { everyMs: number; isActive: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!isActive) return;
    const timer = window.setInterval(() => router.refresh(), everyMs);
    return () => window.clearInterval(timer);
  }, [router, everyMs, isActive]);
  return null;
}
