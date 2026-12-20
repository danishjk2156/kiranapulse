"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { flushOfflineQueue, getOfflineQueueCount } from "@/lib/indexeddb";

export function OfflineStatusPill({ refreshTrigger = 0 }: { refreshTrigger?: number }) {
  const [online, setOnline] = useState<boolean>(true);
  const [queuedCount, setQueuedCount] = useState<number>(0);
  const [syncing, setSyncing] = useState<boolean>(false);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await flushOfflineQueue(API_BASE_URL);
      setQueuedCount(result.remaining);
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    setOnline(navigator.onLine);
    void getOfflineQueueCount().then(setQueuedCount);

    const handleOnline = () => {
      setOnline(true);
      void syncNow();
    };
    const handleOffline = () => {
      setOnline(false);
      void getOfflineQueueCount().then(setQueuedCount);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [syncNow]);

  useEffect(() => {
    void getOfflineQueueCount().then(setQueuedCount);
  }, [refreshTrigger]);

  if (!online) {
    return (
      <span
        role="status"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-200 bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-semibold text-[#92400E]"
      >
        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="tabular-nums">
          Offline{queuedCount > 0 ? ` · ${queuedCount} queued` : " ready"}
        </span>
      </span>
    );
  }

  if (queuedCount > 0 || syncing) {
    return (
      <button
        type="button"
        onClick={() => void syncNow()}
        aria-label={`Sync ${queuedCount} queued offline ${queuedCount === 1 ? "item" : "items"}`}
        className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-full border border-amber-200 bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-semibold text-[#92400E] transition-colors duration-150 hover:bg-amber-200"
      >
        <RefreshCw
          className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
          aria-hidden="true"
        />
        <span className="tabular-nums">
          Syncing {queuedCount}
        </span>
      </button>
    );
  }

  return (
    <span
      role="status"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#E8F3F0] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C4D]"
    >
      <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
      Offline ready
    </span>
  );
}
