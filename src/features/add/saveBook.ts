import { fetchCoverBlob } from "@/features/import/covers";
import type { BookSearchResult, ParsedBook } from "@/features/import/types";
import { appendBookContent, createBook, setBookContent, setCover, type BookMetadataInput } from "@/lib/db/books";
import { db } from "@/lib/db/schema";
import { hasRoomFor } from "@/lib/db/storage";
import { AppError } from "@/lib/errors";
import { initialWpmForNewBook } from "@/lib/settings";
import type { Book, Chapter } from "@/lib/types";

/** Where imported text goes: a new book, or a book already in the library. */
export type SaveTarget =
  | { kind: "new" }
  | { kind: "attach"; book: Book }
  | { kind: "replace"; book: Book }
  | { kind: "append"; book: Book };

const BYTES_PER_CHAR = 2; // IndexedDB keeps strings as UTF-16

function estimateBytes(chapters: readonly Chapter[], cover?: Blob): number {
  let characters = 0;
  for (const chapter of chapters) {
    characters += chapter.title.length;
    for (const paragraph of chapter.paragraphs) characters += paragraph.length + 1;
  }
  return characters * BYTES_PER_CHAR + (cover?.size ?? 0);
}

async function ensureRoom(chapters: readonly Chapter[], cover?: Blob): Promise<void> {
  if (await hasRoomFor(estimateBytes(chapters, cover))) return;
  throw new AppError(
    "storage-full",
    "There isn't enough storage space on this device for this book. Delete books you've finished, or free up space on the device, then try again.",
  );
}

/** A stored copy of the cover so it shows offline; falls back to the remote URL when the image can't be fetched. */
async function coverFor(metadata: { coverUrl?: string }, cover?: Blob): Promise<Blob | undefined> {
  if (cover) return cover;
  if (!metadata.coverUrl) return undefined;
  return (await fetchCoverBlob(metadata.coverUrl)) ?? undefined;
}

/** Adds a book with no text yet (found by barcode or search, with no free copy). Returns its id. */
export async function saveMetadataOnly(result: BookSearchResult): Promise<string> {
  return createBook({ metadata: result.metadata, cover: await coverFor(result.metadata), initialWpm: initialWpmForNewBook() });
}

/** Saves imported text as a new book or into an existing one. Returns the book's id. */
export async function saveImported(parsed: ParsedBook, metadata: BookMetadataInput, target: SaveTarget): Promise<string> {
  await ensureRoom(parsed.chapters, parsed.cover);
  if (target.kind === "new") {
    return createBook({
      metadata,
      chapters: parsed.chapters,
      cover: await coverFor(metadata, parsed.cover),
      initialWpm: initialWpmForNewBook(),
    });
  }
  const { book } = target;
  if (target.kind === "append") {
    const [first, ...rest] = parsed.chapters;
    // Without a heading on the new pages, OCR names their chapter after the book: continue the last chapter instead.
    const chapters = first && first.title === book.title ? [{ ...first, title: "" }, ...rest] : parsed.chapters;
    await appendBookContent(book.id, chapters);
  } else {
    await setBookContent(book.id, parsed.chapters, {
      source: metadata.source,
      sourceDetail: metadata.sourceDetail,
      sourceUrl: metadata.sourceUrl,
    });
  }
  if (parsed.cover && !(await db.covers.get(book.id))) await setCover(book.id, parsed.cover);
  return book.id;
}

export type AddMethod = "scan" | "isbn" | "search" | "upload" | "pages" | "find";

/** /add/?method=…[&bookId=…]; with a bookId the text goes into that book. */
export function addHref(method: AddMethod, bookId?: string): string {
  return `/add/?method=${method}${bookId ? `&bookId=${encodeURIComponent(bookId)}` : ""}`;
}

/** Turns a file name like "my_book-v2.pdf" into "my book v2". */
export function titleFromFileName(name: string): string {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
