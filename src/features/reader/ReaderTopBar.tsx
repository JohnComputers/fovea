"use client";

import { ArrowLeft, BookmarkPlus, BookOpenText, List, Maximize, Minimize, Type, Zap } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { IconButton } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import type { ReadingMode } from "@/lib/types";

function subscribeFullscreen(callback: () => void): () => void {
  document.addEventListener("fullscreenchange", callback);
  return () => document.removeEventListener("fullscreenchange", callback);
}

const noopSubscribe = () => () => {};

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    toast("Full screen isn't available in this browser.", { tone: "error" });
  }
}

type ReaderTopBarProps = {
  bookId: string;
  title: string;
  mode: ReadingMode;
  /** Hidden while speed reading so only the word is on screen. */
  isHidden: boolean;
  onToggleMode: () => void;
  onBookmark: () => void;
  onOpenContents: () => void;
  onOpenSettings: () => void;
};

export function ReaderTopBar({ bookId, title, mode, isHidden, onToggleMode, onBookmark, onOpenContents, onOpenSettings }: ReaderTopBarProps) {
  const isFullscreen = useSyncExternalStore(subscribeFullscreen, () => Boolean(document.fullscreenElement), () => false);
  // iPhone Safari has no full-screen API; installed to the home screen the app is full screen anyway.
  const canFullscreen = useSyncExternalStore(noopSubscribe, () => Boolean(document.fullscreenEnabled), () => false);
  const isRsvp = mode === "rsvp";

  return (
    <header
      inert={isHidden}
      className={`fixed inset-x-0 top-0 z-20 bg-bg/85 pt-safe backdrop-blur-lg transition duration-300 ${
        isHidden ? "pointer-events-none -translate-y-2 opacity-0" : "opacity-100"
      }`}
    >
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-0.5 px-1.5">
        <Link
          href={`/book/?id=${encodeURIComponent(bookId)}`}
          aria-label="Back to book details"
          title="Back"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-2"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <p className="min-w-0 flex-1 truncate px-1 text-sm font-medium text-muted">{title}</p>
        <IconButton label={isRsvp ? "Read normally" : "Speed read"} onClick={onToggleMode}>
          {isRsvp ? <BookOpenText aria-hidden className="size-5" /> : <Zap aria-hidden className="size-5" />}
        </IconButton>
        <IconButton label="Add bookmark" onClick={onBookmark}>
          <BookmarkPlus aria-hidden className="size-5" />
        </IconButton>
        <IconButton label="Contents, bookmarks and search" onClick={onOpenContents}>
          <List aria-hidden className="size-5" />
        </IconButton>
        <IconButton label="Display settings" onClick={onOpenSettings}>
          <Type aria-hidden className="size-5" />
        </IconButton>
        {canFullscreen && (
          <IconButton label={isFullscreen ? "Exit full screen" : "Full screen"} onClick={() => void toggleFullscreen()}>
            {isFullscreen ? <Minimize aria-hidden className="size-5" /> : <Maximize aria-hidden className="size-5" />}
          </IconButton>
        )}
      </div>
    </header>
  );
}
