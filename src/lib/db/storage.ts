import { AppError, toAppError } from "@/lib/errors";
import { db } from "./schema";

/** Runs a database write and turns "disk full" into a clear, actionable error. */
export async function guardStorage<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    const appError = toAppError(error);
    if (appError.code === "storage-full") {
      throw new AppError(
        "storage-full",
        "Your device is out of space for books. Delete books you've finished (Library → book → Delete) or free up space on your device, then try again.",
      );
    }
    throw error;
  }
}

export interface StorageEstimate {
  usage: number;
  quota: number;
}

export async function getStorageEstimate(): Promise<StorageEstimate | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return { usage, quota };
}

export async function isStoragePersisted(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persisted) return false;
  return navigator.storage.persisted();
}

/** Asks the browser not to evict the library when the device runs low on space. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

/** Free space check before a large import. Returns false only when we know it will not fit. */
export async function hasRoomFor(bytes: number): Promise<boolean> {
  const estimate = await getStorageEstimate();
  if (!estimate || !estimate.quota) return true;
  return estimate.quota - estimate.usage > bytes * 1.2;
}

/** Deletes every book, progress record, statistic and setting on this device. */
export async function clearAllData(): Promise<void> {
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("fovea:")) localStorage.removeItem(key);
  }
}
