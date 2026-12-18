"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/BookCover";
import { ProgressBar } from "@/components/ui/Feedback";
import { toast } from "@/components/ui/Toast";
import { toggleFavorite } from "@/lib/db/books";
import { errorMessage } from "@/lib/errors";
import { formatDuration, formatRelativeDate, joinAuthors } from "@/lib/format";
import { readingState, timeLeftMs, type LibraryEntry } from "./useLibrary";

export function lastOpenedLabel(timestamp: number | undefined): string {
  if (!timestamp) return "Not opened yet";
  const relative = formatRelativeDate(timestamp);
  return `Opened ${relative === "Today" || relative === "Yesterday" ? relative.toLowerCase() : relative}`;
}

function statusLabel(entry: LibraryEntry): string {
  if (!entry.book.hasText) return "No text yet";
  const state = readingState(entry);
  if (state === "completed") return "Finished";
  const left = formatDuration(timeLeftMs(entry) ?? 0);
  if (state === "not-started") return `${left} to read`;
  return `${Math.round(entry.progress?.percent ?? 0)}% · ${left} left`;
}

export function BookCard({ entry }: { entry: LibraryEntry }) {
  const { book, progress } = entry;
  const isReading = readingState(entry) === "reading";

  const handleFavorite = () => {
    toggleFavorite(book.id).catch((error: unknown) => toast(errorMessage(error), { tone: "error" }));
  };

  return (
    <li className="group relative">
      <Link href={`/book/?id=${encodeURIComponent(book.id)}`} className="block rounded-xl outline-offset-4">
        <BookCover book={book} className="w-full transition-transform duration-200 group-hover:-translate-y-0.5" />
        <h3 className="mt-2.5 line-clamp-2 text-[15px] leading-snug font-semibold">{book.title}</h3>
        <p className="mt-0.5 truncate text-sm text-muted">{joinAuthors(book.authors)}</p>
        {isReading && <ProgressBar value={progress?.percent ?? 0} label={`${Math.round(progress?.percent ?? 0)}% read`} className="mt-2" />}
        <p className="mt-1.5 text-xs text-muted">{statusLabel(entry)}</p>
        <p className="text-xs text-faint">{lastOpenedLabel(book.lastOpenedAt)}</p>
      </Link>
      <button
        type="button"
        aria-pressed={book.favorite}
        aria-label={book.favorite ? `Remove ${book.title} from favorites` : `Add ${book.title} to favorites`}
        title={book.favorite ? "Remove from favorites" : "Add to favorites"}
        onClick={handleFavorite}
        className="absolute top-1.5 right-1.5 flex size-10 items-center justify-center rounded-full bg-bg/80 backdrop-blur transition hover:bg-bg"
      >
        <Star aria-hidden className={`size-5 ${book.favorite ? "text-accent" : "text-muted"}`} fill={book.favorite ? "currentColor" : "none"} />
      </button>
    </li>
  );
}
