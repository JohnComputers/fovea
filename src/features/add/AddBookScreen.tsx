"use client";

import { Camera, ChevronRight, FileUp, Hash, ScanBarcode, Search, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, Spinner } from "@/components/ui/Feedback";
import { Page, PageHeader } from "@/components/ui/Page";
import { getBook } from "@/lib/db/books";
import type { Book } from "@/lib/types";
import { BookPreview } from "./BookPreview";
import { LookupPanel } from "./LookupPanel";
import { PagesPanel } from "./PagesPanel";
import { UploadPanel } from "./UploadPanel";
import { addHref, type AddMethod, type SaveTarget } from "./saveBook";

const TITLES: Record<AddMethod, string> = {
  scan: "Scan the barcode",
  isbn: "Enter the ISBN",
  search: "Search for a book",
  upload: "Upload a file",
  pages: "Scan pages",
  find: "Find a free copy",
};

const MENU: ReadonlyArray<{ method: AddMethod; description: string; icon: LucideIcon }> = [
  { method: "scan", description: "Point your camera at the ISBN barcode on the back cover.", icon: ScanBarcode },
  { method: "isbn", description: "Type the 10- or 13-digit number from the back cover or copyright page.", icon: Hash },
  { method: "search", description: "Find it by title or author in Open Library and Google Books.", icon: Search },
  { method: "upload", description: "A PDF, EPUB or TXT copy you own.", icon: FileUp },
  { method: "pages", description: "Photograph the pages; the text is read on this device.", icon: Camera },
];

function isMethod(value: string | null): value is AddMethod {
  return value !== null && Object.hasOwn(TITLES, value);
}

/** Where imported text goes: a new book, or the book the user came from. */
function targetFor(method: AddMethod, book: Book | null): SaveTarget {
  if (!book) return { kind: "new" };
  if (!book.hasText) return { kind: "attach", book };
  return method === "pages" ? { kind: "append", book } : { kind: "replace", book };
}

/** /add/?method=scan|isbn|search|upload|pages|find[&bookId=…] */
export function AddBookScreen() {
  const params = useSearchParams();
  const method = params.get("method");
  const bookId = params.get("bookId");
  // Keyed so a link to another book starts afresh.
  return <AddBook key={bookId ?? ""} method={isMethod(method) ? method : null} bookId={bookId} />;
}

function AddBook({ method, bookId }: { method: AddMethod | null; bookId: string | null }) {
  // Read once, not live: saving text into the book must not switch the flow's target halfway.
  const [book, setBook] = useState<Book | null | undefined>(bookId ? undefined : null);

  useEffect(() => {
    if (!bookId) return;
    let isCancelled = false;
    getBook(bookId).then(
      (found) => {
        if (!isCancelled) setBook(found ?? null);
      },
      () => {
        if (!isCancelled) setBook(null);
      },
    );
    return () => {
      isCancelled = true;
    };
  }, [bookId]);

  if (book === undefined) return <Spinner className="mx-auto mt-24 size-6 text-muted" label="Loading" />;
  if (bookId && !book) {
    return (
      <Page>
        <EmptyState title="This book isn't in your library" action={<ButtonLink href="/add/">Add a book</ButtonLink>}>
          It may have been deleted.
        </EmptyState>
      </Page>
    );
  }

  const active = method === "find" && !book ? null : method;
  const backHref = book ? `/book/?id=${encodeURIComponent(book.id)}` : active ? "/add/" : undefined;

  return (
    <Page>
      <PageHeader
        title={active ? TITLES[active] : "Add a book"}
        subtitle={book ? `For ${book.title}` : active ? undefined : "Choose how to bring a book into your library."}
        backHref={backHref}
        backLabel={book ? "Back to the book" : "All ways to add a book"}
      />
      {active ? <MethodPanel key={active} method={active} book={book} /> : <MethodMenu />}
    </Page>
  );
}

function MethodPanel({ method, book }: { method: AddMethod; book: Book | null }) {
  const target = targetFor(method, book);
  if (method === "upload") return <UploadPanel target={target} pagesHref={addHref("pages", book?.id)} />;
  if (method === "pages") return <PagesPanel target={target} />;
  if (method === "find") {
    return book && <BookPreview result={{ key: book.id, metadata: book, sources: [], mayHaveFullText: false }} target={target} />;
  }
  return <LookupPanel method={method} target={target} />;
}

function MethodMenu() {
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2">
        {MENU.map(({ method, description, icon: Icon }) => (
          <li key={method}>
            <Link
              href={addHref(method)}
              className="flex min-h-20 items-center gap-4 rounded-3xl bg-surface p-4 shadow-card transition-colors hover:bg-surface-2"
            >
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong">
                <Icon aria-hidden className="size-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{TITLES[method]}</span>
                <span className="mt-0.5 block text-sm text-muted">{description}</span>
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-faint" />
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-muted">
        Books stay on this device. Fovea reads the text of your own files and scans, or of free public-domain copies, and never puts a
        summary in place of a book.
      </p>
    </>
  );
}
