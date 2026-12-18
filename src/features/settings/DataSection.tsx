"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Card, SectionTitle } from "@/components/ui/Page";
import { toast } from "@/components/ui/Toast";
import { importSampleBook, skipFirstRunSample } from "@/features/library/sample";
import { db } from "@/lib/db/schema";
import { clearAllData, getStorageEstimate, isStoragePersisted, requestPersistentStorage, type StorageEstimate } from "@/lib/db/storage";
import { withBase } from "@/lib/env";
import { errorMessage } from "@/lib/errors";
import { formatBytes, plural } from "@/lib/format";

/** Storage use, protection from browser clean-up, the sample book and deleting everything. */
export function DataSection() {
  const router = useRouter();
  const bookCount = useLiveQuery(() => db.books.count(), []);
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null);
  const [isPersisted, setIsPersisted] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    Promise.all([getStorageEstimate(), isStoragePersisted()]).then(
      ([nextEstimate, nextPersisted]) => {
        if (isCancelled) return;
        setEstimate(nextEstimate);
        setIsPersisted(nextPersisted);
      },
      () => undefined, // the storage API is optional; the section just shows less
    );
    return () => {
      isCancelled = true;
    };
  }, [bookCount]);

  const protect = async () => {
    const granted = await requestPersistentStorage();
    setIsPersisted(granted);
    toast(
      granted
        ? "Done. Your browser won't clear your books to free up space."
        : "Your browser didn't allow it. Installing Fovea to your home screen usually helps.",
      { tone: granted ? "success" : "info" },
    );
  };

  const addSample = async () => {
    setIsBusy(true);
    try {
      const id = await importSampleBook();
      toast("The sample book is in your library", {
        tone: "success",
        action: { label: "Open", onClick: () => router.push(`/book/?id=${encodeURIComponent(id)}`) },
      });
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setIsBusy(false);
    }
  };

  const deleteEverything = async () => {
    setIsBusy(true);
    try {
      await clearAllData();
      skipFirstRunSample();
      window.location.assign(withBase("/"));
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
      setIsBusy(false);
      setIsConfirming(false);
    }
  };

  return (
    <Card>
      <SectionTitle>Your data</SectionTitle>
      <p className="text-[15px] text-muted">
        {plural(bookCount ?? 0, "book")}
        {estimate ? ` · ${formatBytes(estimate.usage)} used on this device` : ""}
        {estimate?.quota ? ` · ${formatBytes(Math.max(0, estimate.quota - estimate.usage))} available` : ""}
      </p>
      {isPersisted ? (
        <p className="mt-3 flex items-center gap-2 text-[15px]">
          <ShieldCheck aria-hidden className="size-5 text-success" />
          Protected: your browser won&apos;t clear your books when space runs low.
        </p>
      ) : (
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => void protect()}>
            <ShieldCheck aria-hidden className="size-4" />
            Protect my books from automatic clean-up
          </Button>
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5">
        <Button variant="secondary" size="sm" onClick={() => void addSample()} disabled={isBusy}>
          <Sparkles aria-hidden className="size-4" />
          Add the free sample book
        </Button>
        <Button variant="danger" size="sm" onClick={() => setIsConfirming(true)} disabled={isBusy}>
          <Trash2 aria-hidden className="size-4" />
          Delete all data
        </Button>
      </div>
      <ConfirmDialog
        open={isConfirming}
        title="Delete all data?"
        message="Every book, reading position, bookmark, statistic, speed test result and setting on this device will be deleted. This can't be undone."
        confirmLabel="Delete everything"
        isDestructive
        isBusy={isBusy}
        onConfirm={() => void deleteEverything()}
        onCancel={() => setIsConfirming(false)}
      />
    </Card>
  );
}
