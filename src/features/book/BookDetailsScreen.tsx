"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { BookOpenText, Camera, ChevronLeft, FileUp, FolderPlus, Pencil, RotateCcw, Search, Star, Trash2, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/BookCover";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { EmptyState, Notice, ProgressBar, Spinner } from "@/components/ui/Feedback";
import { Card, Page, SectionTitle } from "@/components/ui/Page";
import { toast } from "@/components/ui/Toast";
import { addHref } from "@/features/add/saveBook";
import { lastOpenedLabel } from "@/features/library/BookCard";
import { readingState, timeLeftMs } from "@/features/library/useLibrary";
import { readerHref } from "@/features/reader/ReaderScreen";
import { deleteBook, toggleFavorite } from "@/lib/db/books";
import { saveProgress } from "@/lib/db/reading";
import { db } from "@/lib/db/schema";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatDuration, formatNumber, joinAuthors, plural } from "@/lib/format";
import type { Book, Progress } from "@/lib/types";
import { CollectionsSheet } from "./CollectionsSheet";
import { EditBookSheet } from "./EditBookSheet";

const DESCRIPTION_PREVIEW_CHARS = 360;

function safeExternalUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}

/** /book/?id=… */
export function BookDetailsScreen() {
  const id = useSearchParams().get("id") ?? "";
  const book = useLiveQuery(async () => (id ? ((await db.books.get(id)) ?? null) : null), [id]);
  const progress = useLiveQuery(async () => (id ? ((await db.progress.get(id)) ?? null) : null), [id]);
  const [isDeleted, setIsDeleted] = useState(false);

  if (book === undefined || progress === undefined || isDeleted) {
    return <Spinner className="mx-auto mt-24 size-6 text-muted" label="Loading book" />;
  }
  if (book === null) {
    return (
      <Page>
        <EmptyState title="This book isn't in your library" action={<ButtonLink href="/library/">Go to your library</ButtonLink>}>
          It may have been deleted, or the link is incomplete.
        </EmptyState>
      </Page>
    );
  }
  return <BookDetails book={book} progress={progress ?? undefined} onDeleted={() => setIsDeleted(true)} />;
}

type BookDetailsProps = { book: Book; progress?: Progress; onDeleted: () => void };

function BookDetails({ book, progress, onDeleted }: BookDetailsProps) {
  const router = useRouter();
  const [sheet, setSheet] = useState<"edit" | "collections" | "delete" | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const bookmarkCount = useLiveQuery(() => db.bookmarks.where("bookId").equals(book.id).count(), [book.id]);

  const handleFavorite = () => {
    toggleFavorite(book.id).catch((error: unknown) => toast(errorMessage(error), { tone: "error" }));
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteBook(book.id);
      onDeleted();
      router.push("/library/");
      toast(`Deleted ${book.title}`);
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
      setIsDeleting(false);
      setSheet(null);
    }
  };

  return (
    <Page>
      <div className="flex items-center justify-between pt-3 pb-3 md:pt-8">
        <Link
          href="/library/"
          className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full pr-3 pl-1.5 text-[15px] font-medium text-muted hover:bg-surface-2 hover:text-ink"
        >
          <ChevronLeft aria-hidden className="size-5" />
          Library
        </Link>
        <div className="flex gap-0.5">
          <IconButton label={book.favorite ? "Remove from favorites" : "Add to favorites"} aria-pressed={book.favorite} onClick={handleFavorite}>
            <Star aria-hidden className={`size-5 ${book.favorite ? "text-accent" : ""}`} fill={book.favorite ? "currentColor" : "none"} />
          </IconButton>
          <IconButton label="Edit title and author" onClick={() => setSheet("edit")}>
            <Pencil aria-hidden className="size-5" />
          </IconButton>
          <IconButton label="Collections" onClick={() => setSheet("collections")}>
            <FolderPlus aria-hidden className="size-5" />
          </IconButton>
          <IconButton label="Delete book" onClick={() => setSheet("delete")}>
            <Trash2 aria-hidden className="size-5" />
          </IconButton>
        </div>
      </div>

      <section className="flex animate-rise flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
        <BookCover book={book} className="mx-auto w-36 shrink-0 sm:mx-0 sm:w-44 md:w-52" />
        <div className="min-w-0 flex-1 text-center sm:pt-2 sm:text-left">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance md:text-[32px]">{book.title}</h1>
          {book.authors.length > 0 && <p className="mt-1.5 text-[17px] text-muted">{joinAuthors(book.authors)}</p>}
          {book.hasText && (
            <p className="mt-3 text-sm text-muted">
              {formatNumber(book.wordCount)} words · {plural(book.chapterCount, "chapter")}
            </p>
          )}
          <ReadActions book={book} progress={progress} />
        </div>
      </section>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {book.hasText && progress && <ProgressCard book={book} progress={progress} bookmarkCount={bookmarkCount ?? 0} />}
        {book.description && <DescriptionCard description={book.description} />}
        <DetailsCard book={book} onEditCollections={() => setSheet("collections")} />
        {book.hasText && <TextSourceCard book={book} />}
      </div>

      {sheet === "edit" && <EditBookSheet book={book} onClose={() => setSheet(null)} />}
      {sheet === "collections" && <CollectionsSheet book={book} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={sheet === "delete"}
        title="Delete this book?"
        message={`${book.title} will be removed from this device with its reading progress and bookmarks. Your reading statistics are kept. This can't be undone.`}
        confirmLabel="Delete book"
        isDestructive
        isBusy={isDeleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setSheet(null)}
      />
    </Page>
  );
}

function ReadActions({ book, progress }: { book: Book; progress?: Progress }) {
  const router = useRouter();

  if (!book.hasText) {
    return (
      <Notice
        tone="info"
        title="No text to read yet"
        className="mt-5 text-left"
        actions={
          <>
            <ButtonLink href={addHref("find", book.id)} size="sm">
              <Search aria-hidden className="size-4" />
              Look for a free copy
            </ButtonLink>
            <ButtonLink href={addHref("upload", book.id)} size="sm" variant="secondary">
              <FileUp aria-hidden className="size-4" />
              Upload your copy
            </ButtonLink>
            <ButtonLink href={addHref("pages", book.id)} size="sm" variant="secondary">
              <Camera aria-hidden className="size-4" />
              Scan pages
            </ButtonLink>
          </>
        }
      >
        Only the book&apos;s details are saved. Fovea never makes up a book&apos;s text, so add a real copy to start reading.
      </Notice>
    );
  }

  const state = readingState({ book, progress });

  const readAgain = async () => {
    try {
      if (progress) await saveProgress({ ...progress, wordIndex: 0, chapterIndex: 0, percent: 0, completed: false, remainingUnits: undefined, updatedAt: Date.now() });
      router.push(readerHref(book.id));
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    }
  };

  return (
    <div className="mt-6 flex flex-col gap-2 sm:flex-row">
      {state === "completed" ? (
        <Button size="lg" onClick={() => void readAgain()}>
          <RotateCcw aria-hidden className="size-5" />
          Read again
        </Button>
      ) : (
        <ButtonLink href={readerHref(book.id)} size="lg">
          <Zap aria-hidden className="size-5" />
          {state === "reading" ? "Continue reading" : "Start speed reading"}
        </ButtonLink>
      )}
      <ButtonLink href={readerHref(book.id, "text")} size="lg" variant="secondary">
        <BookOpenText aria-hidden className="size-5" />
        Read normally
      </ButtonLink>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function ProgressCard({ book, progress, bookmarkCount }: { book: Book; progress: Progress; bookmarkCount: number }) {
  const percent = Math.round(progress.percent);
  const state = readingState({ book, progress });
  return (
    <Card>
      <SectionTitle>Your progress</SectionTitle>
      <ProgressBar value={progress.percent} label={`${percent}% read`} />
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[15px]">
        <Stat label="Read" value={state === "completed" ? "Finished" : `${percent}%`} />
        <Stat label="Time left" value={state === "completed" ? "—" : formatDuration(timeLeftMs({ book, progress }) ?? 0)} />
        <Stat label="Reading speed" value={`${progress.wpm} WPM`} />
        <Stat label="Time spent reading" value={formatDuration(progress.totalReadingMs)} />
        <Stat label="Bookmarks" value={formatNumber(bookmarkCount)} />
        <Stat label="Last opened" value={lastOpenedLabel(book.lastOpenedAt).replace(/^Opened /, "")} />
        {progress.completedAt && <Stat label="Finished on" value={formatDate(progress.completedAt)} />}
      </dl>
    </Card>
  );
}

function DescriptionCard({ description }: { description: string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isLong = description.length > DESCRIPTION_PREVIEW_CHARS;
  return (
    <Card>
      <SectionTitle>About this book</SectionTitle>
      <p className={`text-[15px] leading-relaxed whitespace-pre-line text-muted ${isLong && !isExpanded ? "line-clamp-6" : ""}`}>{description}</p>
      {isLong && (
        <button type="button" onClick={() => setIsExpanded(!isExpanded)} className="mt-2 text-sm font-medium text-accent hover:underline">
          {isExpanded ? "Show less" : "Show more"}
        </button>
      )}
      <p className="mt-3 text-xs text-faint">Description from the book&apos;s publisher listing. It is not part of the book&apos;s text.</p>
    </Card>
  );
}

function DetailsCard({ book, onEditCollections }: { book: Book; onEditCollections: () => void }) {
  const sourceUrl = safeExternalUrl(book.sourceUrl);
  const rows: Array<[string, string]> = [];
  if (book.isbn13) rows.push(["ISBN-13", book.isbn13]);
  if (book.isbn10) rows.push(["ISBN-10", book.isbn10]);
  if (book.publisher) rows.push(["Publisher", book.publisher]);
  if (book.publishedDate) rows.push(["Published", book.publishedDate]);
  if (book.pageCount) rows.push(["Pages", formatNumber(book.pageCount)]);
  if (book.language) rows.push(["Language", book.language.toUpperCase()]);
  if (book.subjects?.length) rows.push(["Subjects", book.subjects.slice(0, 6).join(", ")]);
  rows.push(["Added", formatDate(book.addedAt)]);

  return (
    <Card>
      <SectionTitle>Details</SectionTitle>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
        {book.sourceDetail && (
          <div className="contents">
            <dt className="text-muted">Source</dt>
            <dd className="min-w-0 break-words">
              {sourceUrl ? (
                <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                  {book.sourceDetail}
                </a>
              ) : (
                book.sourceDetail
              )}
            </dd>
          </div>
        )}
        <div className="contents">
          <dt className="text-muted">Collections</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            {book.collections.map((name) => (
              <span key={name} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-sm">
                {name}
              </span>
            ))}
            <button type="button" onClick={onEditCollections} className="text-sm font-medium text-accent hover:underline">
              {book.collections.length ? "Edit" : "Add to a collection"}
            </button>
          </dd>
        </div>
      </dl>
    </Card>
  );
}

function TextSourceCard({ book }: { book: Book }) {
  return (
    <Card>
      <SectionTitle>Book text</SectionTitle>
      <p className="text-[15px] text-muted">
        Missing pages, or a better copy? Add scanned pages to the end, or replace the text with another file. Replacing the text resets your
        position and bookmarks.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <ButtonLink href={addHref("pages", book.id)} variant="secondary" size="sm">
          <Camera aria-hidden className="size-4" />
          Add scanned pages
        </ButtonLink>
        <ButtonLink href={addHref("upload", book.id)} variant="secondary" size="sm">
          <FileUp aria-hidden className="size-4" />
          Replace with a file
        </ButtonLink>
      </div>
    </Card>
  );
}
