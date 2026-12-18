import type { BookMetadataInput } from "@/lib/db/books";
import { AppError, toAppError } from "@/lib/errors";
import { GOOGLE_BOOKS_API_KEY } from "@/lib/env";
import { normalizeForSearch, normalizeTitle } from "@/lib/text";
import { fetchJson } from "./http";
import { isbn13To10, normalizeIsbn } from "./isbn";
import type { BookSearchResult } from "./types";

type SourceName = "google" | "openlibrary";

/** One service's view of a book, before merging. */
interface Candidate {
  title: string;
  authors: string[];
  description?: string;
  pageCount?: number;
  publishedDate?: string;
  publisher?: string;
  language?: string;
  subjects: string[];
  isbn13?: string;
  coverUrl?: string;
  workKey?: string;
  mayHaveFullText: boolean;
  sources: SourceName[];
}

interface GoogleVolume {
  volumeInfo?: {
    title?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    description?: string;
    pageCount?: number;
    industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
    imageLinks?: Record<string, string | undefined>;
    language?: string;
    categories?: string[];
  };
  accessInfo?: { viewability?: string; publicDomain?: boolean };
}

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  isbn?: string[];
  cover_i?: number;
  number_of_pages_median?: number;
  publisher?: string[];
  language?: string[];
  subject?: string[];
  ebook_access?: string;
  id_project_gutenberg?: string[];
  public_scan_b?: boolean;
}

interface OpenLibraryBookData {
  title?: string;
  authors?: Array<{ name?: string }>;
  publish_date?: string;
  number_of_pages?: number;
  cover?: { large?: string; medium?: string };
  publishers?: Array<{ name?: string }>;
  subjects?: Array<{ name?: string }>;
  ebooks?: Array<{ availability?: string }>;
}

interface OpenLibraryEdition {
  works?: Array<{ key?: string }>;
  description?: string | { value?: string };
}

const MAX_SUBJECTS = 8;
const GOOGLE_BASE = "https://www.googleapis.com/books/v1/volumes";
const OL_FIELDS =
  "key,title,subtitle,author_name,first_publish_year,isbn,cover_i,number_of_pages_median,publisher,language,subject,ebook_access,ia,id_project_gutenberg,public_scan_b";
const LANGUAGE_3_TO_2: Record<string, string> = {
  eng: "en", fre: "fr", ger: "de", spa: "es", ita: "it", por: "pt", rus: "ru", lat: "la", dut: "nl", jpn: "ja", chi: "zh", swe: "sv", pol: "pl",
};

const ENTITIES: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">", "&nbsp;": " " };

export function stripHtml(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:amp|quot|#39|lt|gt|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

/** Title without subtitle, accents, punctuation and a leading article. */
export function matchTitle(title: string): string {
  return normalizeTitle(title.split(/\s*(?::|\s[-–—]\s|\()/)[0] ?? title);
}

/** Normalised surname of an author written "First Last" or "Last, First". */
export function matchSurname(author: string): string {
  const name = author.includes(",") ? author.split(",")[0] : (author.trim().split(/\s+/).at(-1) ?? "");
  return normalizeForSearch(name ?? "");
}

function candidateKey(c: Candidate): string {
  return c.isbn13 ?? `${matchTitle(c.title)}|${matchSurname(c.authors[0] ?? "")}`;
}

function isDuplicate(a: Candidate, b: Candidate): boolean {
  if (a.isbn13 && a.isbn13 === b.isbn13) return true;
  const surname = matchSurname(a.authors[0] ?? "");
  return matchTitle(a.title) === matchTitle(b.title) && surname !== "" && surname === matchSurname(b.authors[0] ?? "");
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

function mergeCandidates(a: Candidate, b: Candidate): Candidate {
  const description = [a.description, b.description].filter((d): d is string => !!d).sort((x, y) => y.length - x.length)[0];
  return {
    title: a.title || b.title,
    authors: a.authors.length > 0 ? a.authors : b.authors,
    description,
    pageCount: a.pageCount ?? b.pageCount,
    publishedDate: a.publishedDate ?? b.publishedDate,
    publisher: a.publisher ?? b.publisher,
    language: a.language ?? b.language,
    subjects: unique([...a.subjects, ...b.subjects]).slice(0, MAX_SUBJECTS),
    isbn13: a.isbn13 ?? b.isbn13,
    coverUrl: a.coverUrl ?? b.coverUrl,
    workKey: a.workKey ?? b.workKey,
    mayHaveFullText: a.mayHaveFullText || b.mayHaveFullText,
    sources: unique([...a.sources, ...b.sources]),
  };
}

function toResult(c: Candidate): BookSearchResult {
  const metadata: BookMetadataInput = { title: c.title, authors: c.authors, source: "manual" };
  if (c.isbn13) {
    metadata.isbn13 = c.isbn13;
    const isbn10 = isbn13To10(c.isbn13);
    if (isbn10) metadata.isbn10 = isbn10;
  }
  if (c.description) metadata.description = c.description;
  if (c.pageCount) metadata.pageCount = c.pageCount;
  if (c.publishedDate) metadata.publishedDate = c.publishedDate;
  if (c.publisher) metadata.publisher = c.publisher;
  if (c.language) metadata.language = c.language;
  if (c.subjects.length > 0) metadata.subjects = c.subjects;
  if (c.coverUrl) metadata.coverUrl = c.coverUrl;
  const result: BookSearchResult = {
    key: candidateKey(c),
    metadata,
    sources: c.sources,
    mayHaveFullText: c.mayHaveFullText,
  };
  if (c.workKey) result.openLibraryWorkKey = c.workKey;
  return result;
}

function year(text: string | undefined): string | undefined {
  return text?.match(/\b(1\d{3}|20\d{2})\b/)?.[1];
}

function twoLetter(code: string | undefined): string | undefined {
  if (!code) return undefined;
  const lower = code.toLowerCase();
  if (/^[a-z]{2}$/.test(lower)) return lower;
  return LANGUAGE_3_TO_2[lower];
}

function googleCover(links: Record<string, string | undefined> | undefined): string | undefined {
  if (!links) return undefined;
  const best = ["extraLarge", "large", "medium", "small", "thumbnail", "smallThumbnail"].map((k) => links[k]).find((u) => !!u);
  return best?.replace(/^http:/, "https:").replace(/&edge=curl/g, "");
}

function fromGoogle(volume: GoogleVolume): Candidate | null {
  const info = volume.volumeInfo;
  if (!info?.title) return null;
  const ids = (info.industryIdentifiers ?? []).map((i) => i.identifier).filter((i): i is string => !!i);
  const isbn13 = ids.map((i) => normalizeIsbn(i)).find((i): i is string => !!i);
  return {
    title: info.title,
    authors: info.authors ?? [],
    description: info.description ? stripHtml(info.description) || undefined : undefined,
    pageCount: info.pageCount && info.pageCount > 0 ? info.pageCount : undefined,
    publishedDate: info.publishedDate,
    publisher: info.publisher,
    language: twoLetter(info.language),
    subjects: unique(info.categories ?? []).slice(0, MAX_SUBJECTS),
    isbn13,
    coverUrl: googleCover(info.imageLinks),
    mayHaveFullText: volume.accessInfo?.viewability === "ALL_PAGES" || volume.accessInfo?.publicDomain === true,
    sources: ["google"],
  };
}

function fromOpenLibraryDoc(doc: OpenLibraryDoc): Candidate | null {
  if (!doc.title) return null;
  return {
    title: doc.title,
    authors: doc.author_name ?? [],
    pageCount: doc.number_of_pages_median,
    publishedDate: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
    publisher: doc.publisher?.[0],
    language: twoLetter(doc.language?.[0]),
    subjects: unique(doc.subject ?? []).slice(0, MAX_SUBJECTS),
    isbn13: (doc.isbn ?? []).map((i) => normalizeIsbn(i)).find((i): i is string => !!i),
    coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : undefined,
    workKey: doc.key,
    mayHaveFullText: doc.ebook_access === "public" || (doc.id_project_gutenberg?.length ?? 0) > 0 || doc.public_scan_b === true,
    sources: ["openlibrary"],
  };
}

function googleUrl(query: string, maxResults: number): string {
  const key = GOOGLE_BOOKS_API_KEY ? `&key=${encodeURIComponent(GOOGLE_BOOKS_API_KEY)}` : "";
  return `${GOOGLE_BASE}?q=${encodeURIComponent(query)}&maxResults=${maxResults}${key}`;
}

async function googleByIsbn(isbn13: string, signal?: AbortSignal): Promise<Candidate | null> {
  const body = await fetchJson<{ items?: GoogleVolume[] }>(googleUrl(`isbn:${isbn13}`, 5), { signal });
  const items = body.items ?? [];
  const exact = items.find((v) => v.volumeInfo?.industryIdentifiers?.some((i) => i.identifier && normalizeIsbn(i.identifier) === isbn13));
  const candidate = fromGoogle(exact ?? items[0] ?? {});
  return candidate ? { ...candidate, isbn13 } : null;
}

async function openLibraryByIsbn(isbn13: string, signal?: AbortSignal): Promise<Candidate | null> {
  const key = `ISBN:${isbn13}`;
  const data = await fetchJson<Record<string, OpenLibraryBookData>>(
    `https://openlibrary.org/api/books?bibkeys=${key}&format=json&jscmd=data`,
    { signal },
  );
  const book = data[key];
  if (!book?.title) return null;
  // The edition record carries the description and work key; a missing edition is not an error.
  const edition = await fetchJson<OpenLibraryEdition>(`https://openlibrary.org/isbn/${isbn13}.json`, { signal }).catch((e: unknown) => {
    if (signal?.aborted) throw toAppError(e);
    return null;
  });
  const rawDescription = typeof edition?.description === "string" ? edition.description : edition?.description?.value;
  const coverUrl = book.cover?.large ?? book.cover?.medium ?? `https://covers.openlibrary.org/b/isbn/${isbn13}-L.jpg?default=false`;
  return {
    title: book.title,
    authors: (book.authors ?? []).map((a) => a.name).filter((n): n is string => !!n),
    description: rawDescription ? stripHtml(rawDescription) || undefined : undefined,
    pageCount: book.number_of_pages,
    publishedDate: year(book.publish_date),
    publisher: book.publishers?.[0]?.name,
    subjects: unique((book.subjects ?? []).map((s) => s.name).filter((n): n is string => !!n)).slice(0, MAX_SUBJECTS),
    isbn13,
    coverUrl,
    workKey: edition?.works?.[0]?.key,
    mayHaveFullText: book.ebooks?.some((e) => e.availability === "full") ?? false,
    sources: ["openlibrary"],
  };
}

/** Throws when every source failed (preferring offline, then rate-limited); returns the values otherwise. */
function collect<T>(settled: Array<PromiseSettledResult<T>>): T[] {
  const errors = settled.flatMap((s) => (s.status === "rejected" ? [toAppError(s.reason)] : []));
  const aborted = errors.find((e) => e.code === "aborted");
  if (aborted) throw aborted;
  if (errors.length === settled.length) {
    throw errors.find((e) => e.code === "offline") ?? errors.find((e) => e.code === "rate-limited") ?? errors[0] ?? new AppError("unknown", "Something went wrong.");
  }
  return settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
}

export async function lookupIsbn(isbn13: string, options: { signal?: AbortSignal } = {}): Promise<BookSearchResult | null> {
  const settled = await Promise.allSettled([googleByIsbn(isbn13, options.signal), openLibraryByIsbn(isbn13, options.signal)]);
  const found = collect(settled).filter((c): c is Candidate => c !== null);
  const merged = found.reduce<Candidate | null>((acc, c) => (acc ? mergeCandidates(acc, c) : c), null);
  return merged ? toResult(merged) : null;
}

export async function searchBooks(
  query: string,
  options: { signal?: AbortSignal; limit?: number } = {},
): Promise<BookSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const limit = options.limit ?? 20;
  const { signal } = options;
  const settled = await Promise.allSettled([
    fetchJson<{ items?: GoogleVolume[] }>(googleUrl(q, Math.min(limit, 40)), { signal }).then((b) =>
      (b.items ?? []).map(fromGoogle).filter((c): c is Candidate => c !== null),
    ),
    fetchJson<{ docs?: OpenLibraryDoc[] }>(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${OL_FIELDS}&limit=${Math.min(limit, 40)}`,
      { signal },
    ).then((b) => (b.docs ?? []).map(fromOpenLibraryDoc).filter((c): c is Candidate => c !== null)),
  ]);
  const lists = collect(settled);
  const interleaved: Candidate[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) for (const list of lists) if (list[i]) interleaved.push(list[i]);

  const merged: Candidate[] = [];
  for (const c of interleaved) {
    const index = merged.findIndex((m) => isDuplicate(m, c));
    if (index >= 0) merged[index] = mergeCandidates(merged[index], c);
    else merged.push(c);
  }
  return merged.slice(0, limit).map(toResult);
}
