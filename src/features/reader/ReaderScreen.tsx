"use client";

import { ArrowLeft, Camera, FileUp, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Feedback";
import { toast } from "@/components/ui/Toast";
import { addBookmark } from "@/lib/db/reading";
import { errorMessage } from "@/lib/errors";
import { useSettings } from "@/lib/settings";
import type { Book, Progress, ReadingMode } from "@/lib/types";
import { buildTimingTable } from "./engine/timing";
import { chapterAt, snippetAt, type TokenizedBook } from "./engine/tokenize";
import { NavigatorSheet, type NavigatorTab } from "./NavigatorSheet";
import { ReaderSettingsSheet } from "./ReaderSettingsSheet";
import { ReaderTopBar } from "./ReaderTopBar";
import { RsvpView, type ReaderViewHandle } from "./RsvpView";
import { TextView } from "./TextView";
import { useReaderBook } from "./useReaderBook";
import { useReadingTracker } from "./useReadingTracker";

export function readerHref(bookId: string, mode: ReadingMode = "rsvp"): string {
  return `/read/?id=${encodeURIComponent(bookId)}${mode === "text" ? "&mode=text" : ""}`;
}

/** /read/?id=…&mode=text&at=… — `at` opens the book at a word (used once, then dropped from the address). */
export function ReaderScreen() {
  const params = useSearchParams();
  const bookId = params.get("id") ?? "";
  const initialMode: ReadingMode = params.get("mode") === "text" ? "text" : "rsvp";
  const at = params.get("at");
  const initialAt = at !== null && /^\d+$/.test(at) ? Number(at) : null;
  return <ReaderLoader key={bookId} bookId={bookId} initialMode={initialMode} initialAt={initialAt} />;
}

type LoaderProps = { bookId: string; initialMode: ReadingMode; initialAt: number | null };

function ReaderLoader({ bookId, initialMode, initialAt }: LoaderProps) {
  const state = useReaderBook(bookId);

  if (state.status === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center text-muted">
        <Spinner className="size-6" label="Opening book" />
      </div>
    );
  }
  if (state.status === "missing") {
    return (
      <ReaderMessage title="This book isn't in your library" backHref="/library/">
        <p>It may have been deleted, or the link is incomplete.</p>
        <ButtonLink href="/library/" className="mt-6">
          Go to your library
        </ButtonLink>
      </ReaderMessage>
    );
  }
  if (state.status === "error") {
    return (
      <ReaderMessage title="The book couldn't be opened" backHref="/library/">
        <p>{state.message}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </ReaderMessage>
    );
  }
  if (state.status === "no-text") return <NoTextMessage book={state.book} />;
  return <Reader book={state.book} tokenized={state.tokenized} progress={state.progress} initialMode={initialMode} initialAt={initialAt} />;
}

function ReaderMessage({ title, backHref, children }: { title: string; backHref: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-safe">
      <Link href={backHref} aria-label="Back" className="-ml-2 mt-3 inline-flex size-11 items-center justify-center rounded-full hover:bg-surface-2">
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      <div className="flex flex-1 flex-col justify-center pb-24 text-center text-muted">
        <h1 className="mb-2 text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function NoTextMessage({ book }: { book: Book }) {
  const id = encodeURIComponent(book.id);
  return (
    <ReaderMessage title="There's no text to read yet" backHref={`/book/?id=${id}`}>
      <p>
        Only the details of <span className="font-medium text-ink">{book.title}</span> are saved. Add the book&apos;s text to start
        reading.
      </p>
      <div className="mt-6 flex flex-col gap-2">
        <ButtonLink href={`/add/?method=find&bookId=${id}`}>
          <Search aria-hidden className="size-4" />
          Look for a free copy
        </ButtonLink>
        <ButtonLink href={`/add/?method=upload&bookId=${id}`} variant="secondary">
          <FileUp aria-hidden className="size-4" />
          Upload your copy
        </ButtonLink>
        <ButtonLink href={`/add/?method=pages&bookId=${id}`} variant="secondary">
          <Camera aria-hidden className="size-4" />
          Scan its pages
        </ButtonLink>
      </div>
    </ReaderMessage>
  );
}

type ReaderProps = {
  book: Book;
  tokenized: TokenizedBook;
  progress: Progress;
  initialMode: ReadingMode;
  initialAt: number | null;
};

function Reader({ book, tokenized, progress, initialMode, initialAt }: ReaderProps) {
  const router = useRouter();
  const settings = useSettings();
  const tracker = useReadingTracker(book.id, tokenized, initialAt === null ? progress : { ...progress, wordIndex: initialAt });
  const [mode, setMode] = useState(initialMode);
  const [position, setPosition] = useState(() => tracker.current.wordIndex);
  const [wpm, setWpm] = useState(() => tracker.current.wpm);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sheet, setSheet] = useState<"navigator" | "settings" | null>(null);
  const [navigatorTab, setNavigatorTab] = useState<NavigatorTab>("contents");
  const viewRef = useRef<ReaderViewHandle>(null);

  const { pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords } = settings;
  const timing = useMemo(
    () => ({ pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords }),
    [pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords],
  );
  const table = useMemo(() => buildTimingTable(tokenized.words, tokenized.flags, timing), [tokenized, timing]);

  useEffect(() => {
    tracker.setTimingTable(table);
  }, [tracker, table]);

  // A start word from the address is used once; reloading should resume from the saved place.
  useEffect(() => {
    if (initialAt !== null) router.replace(readerHref(book.id, initialMode), { scroll: false });
  }, [book.id, initialAt, initialMode, router]);

  const pauseView = () => viewRef.current?.pause();

  const openNavigator = (tab: NavigatorTab = "contents") => {
    pauseView();
    setNavigatorTab(tab);
    setSheet("navigator");
  };

  const openSettings = () => {
    pauseView();
    setSheet("settings");
  };

  const switchMode = (next: ReadingMode, at?: number) => {
    pauseView();
    if (at !== undefined) tracker.setPosition(at);
    tracker.save();
    setPosition(tracker.current.wordIndex);
    setIsPlaying(false);
    setMode(next);
    router.replace(readerHref(book.id, next), { scroll: false });
  };

  const changeWpm = (value: number) => {
    tracker.setWpm(value);
    setWpm(tracker.current.wpm);
  };

  const jumpTo = (wordIndex: number) => {
    setSheet(null);
    viewRef.current?.seek(wordIndex);
  };

  const bookmarkAt = (wordIndex: number) => {
    addBookmark({
      bookId: book.id,
      wordIndex,
      chapterIndex: chapterAt(tokenized, wordIndex),
      snippet: snippetAt(tokenized, wordIndex, 0, 16),
    }).then(
      () => toast("Bookmark added", { tone: "success", action: { label: "Show", onClick: () => openNavigator("bookmarks") } }),
      (error: unknown) => toast(errorMessage(error), { tone: "error" }),
    );
  };

  const handleReachEnd = () => {
    if (tracker.current.completed) return;
    tracker.markCompleted();
    toast(`You finished ${book.title}. It's now on your Completed shelf.`, { tone: "success" });
  };

  return (
    <div className="relative h-dvh overflow-hidden">
      <ReaderTopBar
        bookId={book.id}
        title={book.title}
        mode={mode}
        isHidden={isPlaying}
        onToggleMode={() => switchMode(mode === "rsvp" ? "text" : "rsvp")}
        onBookmark={() => bookmarkAt(tracker.current.wordIndex)}
        onOpenContents={() => openNavigator()}
        onOpenSettings={openSettings}
      />
      {mode === "rsvp" ? (
        <RsvpView
          ref={viewRef}
          bookId={book.id}
          bookTitle={book.title}
          book={tokenized}
          tracker={tracker}
          settings={settings}
          timing={timing}
          table={table}
          wpm={wpm}
          onWpmChange={changeWpm}
          onPositionChange={setPosition}
          onPlayingChange={setIsPlaying}
          onOpenContents={() => openNavigator()}
        />
      ) : (
        <TextView
          ref={viewRef}
          book={tokenized}
          tracker={tracker}
          settings={settings}
          startIndex={position}
          onPositionChange={setPosition}
          onStartRsvp={(wordIndex) => switchMode("rsvp", wordIndex)}
          onBookmark={bookmarkAt}
          onReachEnd={handleReachEnd}
        />
      )}
      <NavigatorSheet
        open={sheet === "navigator"}
        tab={navigatorTab}
        onTabChange={setNavigatorTab}
        onClose={() => setSheet(null)}
        bookId={book.id}
        book={tokenized}
        position={position}
        onJump={jumpTo}
      />
      <ReaderSettingsSheet open={sheet === "settings"} onClose={() => setSheet(null)} />
    </div>
  );
}
