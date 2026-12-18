"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Bookmark as BookmarkIcon, Trash2 } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { IconButton } from "@/components/ui/Button";
import { Segmented, TextField } from "@/components/ui/Controls";
import { Sheet } from "@/components/ui/Dialog";
import { EmptyState, Spinner } from "@/components/ui/Feedback";
import { toast } from "@/components/ui/Toast";
import { addBookmark, deleteBookmark } from "@/lib/db/reading";
import { db } from "@/lib/db/schema";
import { errorMessage } from "@/lib/errors";
import { formatNumber, formatRelativeDate } from "@/lib/format";
import type { Bookmark } from "@/lib/types";
import { chapterAt, chapterRange, snippetAt, type TokenizedBook } from "./engine/tokenize";
import { getSearchIndex, searchBook } from "./search";
import { percentOf } from "./useReadingTracker";

export type NavigatorTab = "contents" | "bookmarks" | "search";

const TABS = [
  { value: "contents", label: "Contents" },
  { value: "bookmarks", label: "Bookmarks" },
  { value: "search", label: "Search" },
] as const;

const MIN_QUERY_LENGTH = 2;

type NavigatorSheetProps = {
  open: boolean;
  tab: NavigatorTab;
  onTabChange: (tab: NavigatorTab) => void;
  onClose: () => void;
  bookId: string;
  book: TokenizedBook;
  position: number;
  onJump: (wordIndex: number) => void;
};

/** Chapters, bookmarks and search: every way to jump to a place in the book. */
export function NavigatorSheet({ open, tab, onTabChange, onClose, bookId, book, position, onJump }: NavigatorSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Go to" isWide>
      <Segmented label="Show" value={tab} options={TABS} onChange={onTabChange} className="mb-4 w-full" />
      {tab === "contents" && <ContentsList book={book} position={position} onJump={onJump} />}
      {tab === "bookmarks" && <BookmarksList bookId={bookId} book={book} onJump={onJump} />}
      {tab === "search" && <SearchPanel book={book} onJump={onJump} />}
    </Sheet>
  );
}

function chapterName(book: TokenizedBook, chapter: number): string {
  return book.chapterTitles[chapter] || `Chapter ${chapter + 1}`;
}

function ContentsList({ book, position, onJump }: { book: TokenizedBook; position: number; onJump: (wordIndex: number) => void }) {
  const currentRef = useRef<HTMLButtonElement>(null);
  const current = chapterAt(book, position);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <ol className="-mx-2">
      {book.chapterTitles.map((_, chapter) => {
        const [start, end] = chapterRange(book, chapter);
        if (end <= start) return null;
        const isCurrent = chapter === current;
        return (
          <li key={chapter}>
            <button
              ref={isCurrent ? currentRef : undefined}
              type="button"
              aria-current={isCurrent ? "true" : undefined}
              onClick={() => onJump(start)}
              className={`flex min-h-12 w-full items-baseline gap-3 rounded-xl px-3 py-2.5 text-left ${
                isCurrent ? "bg-accent-soft font-medium text-accent" : "hover:bg-surface-2"
              }`}
            >
              <span className="min-w-0 flex-1">{chapterName(book, chapter)}</span>
              <span className="shrink-0 text-sm text-muted tabular-nums">{Math.round(percentOf(start, book.words.length))}%</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function BookmarksList({ bookId, book, onJump }: { bookId: string; book: TokenizedBook; onJump: (wordIndex: number) => void }) {
  const bookmarks = useLiveQuery(() => db.bookmarks.where("bookId").equals(bookId).sortBy("wordIndex"), [bookId]);

  const remove = async (bookmark: Bookmark) => {
    try {
      await deleteBookmark(bookmark.id);
      const { bookId: owner, wordIndex, chapterIndex, snippet, note } = bookmark;
      toast("Bookmark deleted", {
        action: { label: "Undo", onClick: () => void addBookmark({ bookId: owner, wordIndex, chapterIndex, snippet, note }) },
      });
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    }
  };

  if (!bookmarks) return <Spinner className="mx-auto my-8 size-6" />;
  if (bookmarks.length === 0) {
    return (
      <EmptyState icon={<BookmarkIcon aria-hidden className="size-6" />} title="No bookmarks yet">
        Tap the bookmark button at the top while reading, or tap a word in normal reading mode.
      </EmptyState>
    );
  }
  return (
    <ul className="-mx-2">
      {bookmarks.map((bookmark) => (
        <li key={bookmark.id} className="flex items-start gap-1">
          <button type="button" onClick={() => onJump(bookmark.wordIndex)} className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2">
            <span className="block text-xs text-muted">
              {chapterName(book, chapterAt(book, bookmark.wordIndex))} · {formatRelativeDate(bookmark.createdAt)}
            </span>
            <span className="mt-0.5 line-clamp-2 block font-serif">{bookmark.snippet}</span>
          </button>
          <IconButton label="Delete bookmark" onClick={() => void remove(bookmark)} className="mt-1">
            <Trash2 aria-hidden className="size-5" />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}

function SearchPanel({ book, onJump }: { book: TokenizedBook; onJump: (wordIndex: number) => void }) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query.trim());
  const isSearching = deferredQuery.length >= MIN_QUERY_LENGTH;
  const result = useMemo(
    () => (isSearching ? searchBook(getSearchIndex(book.words), deferredQuery) : null),
    [book, deferredQuery, isSearching],
  );

  return (
    <div>
      <TextField
        label="Search in this book"
        hideLabel
        type="search"
        placeholder="Search in this book"
        enterKeyHint="search"
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {result && (
        <p className="mt-3 text-sm text-muted" role="status">
          {result.hits.length === 0
            ? `No matches for “${deferredQuery}”.`
            : result.isTruncated
              ? `Showing the first ${formatNumber(result.hits.length)} matches`
              : `${formatNumber(result.hits.length)} ${result.hits.length === 1 ? "match" : "matches"}`}
        </p>
      )}
      {result && result.hits.length > 0 && (
        <ul className="-mx-2 mt-2">
          {result.hits.map((wordIndex) => (
            <li key={wordIndex}>
              <button type="button" onClick={() => onJump(wordIndex)} className="w-full rounded-xl px-3 py-2.5 text-left hover:bg-surface-2">
                <span className="block text-xs text-muted">{chapterName(book, chapterAt(book, wordIndex))}</span>
                <span className="mt-0.5 line-clamp-2 block font-serif">{snippetAt(book, wordIndex, 5, 14)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
