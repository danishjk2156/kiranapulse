import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export type OfflineQueueKind = "MERCHANT_CONFIRM" | "ORDER_CHECKOUT";

export interface OfflineQueueItem {
  id: string;
  kind: OfflineQueueKind;
  endpoint: string;
  payload: unknown;
  createdAt: string;
}

interface KiranaPulseDB extends DBSchema {
  offline_queue: {
    key: string;
    value: OfflineQueueItem;
    indexes: { "by-created": string };
  };
}

const DB_NAME = "kiranapulse-offline-v1";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<KiranaPulseDB>> | null = null;

function getDb(): Promise<IDBPDatabase<KiranaPulseDB>> {
  if (!dbPromise) {
    dbPromise = openDB<KiranaPulseDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("offline_queue")) {
          const store = db.createObjectStore("offline_queue", { keyPath: "id" });
          store.createIndex("by-created", "createdAt");
        }
      },
    });
  }
  return dbPromise;
}

export async function enqueueOfflineAction(
  kind: OfflineQueueKind,
  endpoint: string,
  payload: unknown
): Promise<OfflineQueueItem> {
  const item: OfflineQueueItem = {
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    kind,
    endpoint,
    payload,
    createdAt: new Date().toISOString(),
  };
  const db = await getDb();
  await db.put("offline_queue", item);
  return item;
}

export async function listOfflineQueue(): Promise<OfflineQueueItem[]> {
  if (typeof window === "undefined") return [];
  const db = await getDb();
  return db.getAllFromIndex("offline_queue", "by-created");
}

export async function getOfflineQueueCount(): Promise<number> {
  if (typeof window === "undefined") return 0;
  const db = await getDb();
  return db.count("offline_queue");
}

export async function removeOfflineItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("offline_queue", id);
}

export async function flushOfflineQueue(
  apiBaseUrl: string
): Promise<{ synced: number; remaining: number }> {
  if (typeof window === "undefined" || !navigator.onLine) {
    const remaining = await getOfflineQueueCount();
    return { synced: 0, remaining };
  }

  const items = await listOfflineQueue();
  let synced = 0;

  for (const item of items) {
    try {
      const res = await fetch(`${apiBaseUrl}${item.endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        await removeOfflineItem(item.id);
        synced += 1;
      } else if (res.status >= 400 && res.status < 500) {
        // Non-retryable client/validation error: drop poisoned item so queue does not stall forever
        await removeOfflineItem(item.id);
      }
    } catch {
      // Network still unreachable; stop flushing and retry on next online event
      break;
    }
  }

  const remaining = await getOfflineQueueCount();
  return { synced, remaining };
}
