import { AppError, toAppError } from "@/lib/errors";
import { fetchJson, fetchText } from "./http";
import { matchSurname, matchTitle } from "./metadata";
import type { DownloadedText, FullTextCandidate, ImportOptions } from "./types";

export interface FullTextQuery {
  title: string;
  authors: string[];
  isbn13?: string;
  openLibraryWorkKey?: string;
}

interface ArchiveSearchDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
}

interface ArchiveFile {
  name?: string;
  format?: string;
  size?: string;
}

interface ArchiveMetadata {
  files?: ArchiveFile[];
  metadata?: { collection?: string | string[]; "access-restricted-item"?: string };
}

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  ebook_access?: string;
  ia?: string[];
  id_project_gutenberg?: string[];
}

const MAX_PER_SOURCE = 3;
const LENDING_COLLECTIONS = ["inlibrary", "printdisabled", "lendinglibrary"];
const MAX_DOWNLOAD_BYTES = 30_000_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const OL_FIELDS = "key,title,author_name,ebook_access,ia,id_project_gutenberg,public_scan_b";

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

function toArray(value: string | string[] | undefined): string[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

function matchesBook(book: FullTextQuery, title: string, authors: string[]): boolean {
  const surname = matchSurname(book.authors[0] ?? "");
  if (matchTitle(title) !== matchTitle(book.title)) return false;
  // Without a known author, a title match alone is too weak to offer a book as "the" copy.
  return surname !== "" && authors.some((a) => matchSurname(a) === surname);
}

function words(text: string): string {
  return text.replace(/[^\p{L}\p{N}\s]+/gu, " ").replace(/\s+/g, " ").trim();
}

/** Picks the best plain-text file of a Project Gutenberg item: -0.txt (UTF-8), then -8.txt, then any .txt. */
export function pickGutenbergTextFile(files: readonly ArchiveFile[]): ArchiveFile | undefined {
  const texts = files.filter((f) => f.name && /\.txt$/i.test(f.name) && !/_djvu\.txt$/i.test(f.name) && !/_meta\.txt$/i.test(f.name));
  return texts.find((f) => /-0\.txt$/i.test(f.name ?? "")) ?? texts.find((f) => /-8\.txt$/i.test(f.name ?? "")) ?? texts[0];
}

function downloadUrl(identifier: string, name: string): string {
  return `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(name)}`;
}

async function archiveMetadata(identifier: string, signal?: AbortSignal): Promise<ArchiveMetadata | null> {
  try {
    return await fetchJson<ArchiveMetadata>(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, { signal });
  } catch (error) {
    if (signal?.aborted) throw toAppError(error);
    return null;
  }
}

async function gutenbergViaArchive(book: FullTextQuery, signal?: AbortSignal): Promise<FullTextCandidate[]> {
  const surname = matchSurname(book.authors[0] ?? "");
  if (!surname) return [];
  const q = `collection:gutenberg AND title:(${words(book.title.split(/[:(]/)[0] ?? book.title)}) AND creator:(${surname})`;
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&fl[]=creator&rows=10&output=json`;
  const body = await fetchJson<{ response?: { docs?: ArchiveSearchDoc[] } }>(url, { signal });
  const docs = (body.response?.docs ?? []).filter(
    (d) => d.identifier?.endsWith("gut") && matchesBook(book, first(d.title), toArray(d.creator)),
  );
  const found = await Promise.all(
    docs.slice(0, MAX_PER_SOURCE).map(async (doc): Promise<FullTextCandidate | null> => {
      const identifier = doc.identifier ?? "";
      const meta = await archiveMetadata(identifier, signal);
      const file = pickGutenbergTextFile(meta?.files ?? []);
      if (!file?.name) return null;
      const size = Number(file.size);
      return {
        id: `archive-gutenberg:${identifier}`,
        provider: "archive-gutenberg",
        label: "Project Gutenberg e-text (via Internet Archive)",
        url: downloadUrl(identifier, file.name),
        kind: "download",
        quality: "clean",
        ...(Number.isFinite(size) && size > 0 ? { sizeBytes: size } : {}),
      };
    }),
  );
  return found.filter((c): c is FullTextCandidate => c !== null);
}

async function openLibraryDocs(book: FullTextQuery, signal?: AbortSignal): Promise<OpenLibraryDoc[]> {
  const q = `title:"${words(book.title.split(/[:(]/)[0] ?? book.title)}" author:"${words(book.authors[0] ?? "")}"`;
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${OL_FIELDS}&limit=10`;
  const body = await fetchJson<{ docs?: OpenLibraryDoc[] }>(url, { signal });
  return (body.docs ?? []).filter(
    (d) => d.key === book.openLibraryWorkKey || (d.title && matchesBook(book, d.title, d.author_name ?? [])),
  );
}

function isLendingOrRestricted(meta: ArchiveMetadata): boolean {
  const collections = toArray(meta.metadata?.collection);
  if (collections.some((c) => LENDING_COLLECTIONS.includes(c))) return true;
  return meta.metadata?.["access-restricted-item"]?.toLowerCase() === "true";
}

async function publicScans(docs: OpenLibraryDoc[], skip: ReadonlySet<string>, signal?: AbortSignal): Promise<FullTextCandidate[]> {
  const identifiers = [
    ...new Set(docs.filter((d) => d.ebook_access === "public").flatMap((d) => d.ia ?? [])),
  ].filter((id) => !id.endsWith("gut") && !skip.has(id));
  const found = await Promise.all(
    identifiers.slice(0, MAX_PER_SOURCE).map(async (identifier): Promise<FullTextCandidate | null> => {
      const meta = await archiveMetadata(identifier, signal);
      if (!meta || isLendingOrRestricted(meta)) return null;
      const name = `${identifier}_djvu.txt`;
      const file = (meta.files ?? []).find((f) => f.name === name);
      if (!file) return null;
      const size = Number(file.size);
      return {
        id: `archive-scan:${identifier}`,
        provider: "archive-scan",
        label: "Public-domain scan, machine-read text (via Internet Archive)",
        url: downloadUrl(identifier, name),
        kind: "download",
        quality: "ocr",
        ...(Number.isFinite(size) && size > 0 ? { sizeBytes: size } : {}),
      };
    }),
  );
  return found.filter((c): c is FullTextCandidate => c !== null);
}

/** Looks for legal full text, best first. An empty array is normal for books still in copyright. */
export async function findFullText(book: FullTextQuery, options: { signal?: AbortSignal } = {}): Promise<FullTextCandidate[]> {
  const { signal } = options;
  const settled = await Promise.allSettled([gutenbergViaArchive(book, signal), openLibraryDocs(book, signal)]);
  const errors = settled.flatMap((s) => (s.status === "rejected" ? [toAppError(s.reason)] : []));
  const aborted = errors.find((e) => e.code === "aborted");
  if (aborted) throw aborted;
  if (errors.length === settled.length) {
    throw errors.find((e) => e.code === "offline") ?? errors.find((e) => e.code === "rate-limited") ?? errors[0] ?? new AppError("unknown", "Something went wrong.");
  }
  const clean = settled[0].status === "fulfilled" ? settled[0].value : [];
  const docs = settled[1].status === "fulfilled" ? settled[1].value : [];

  const scans = await publicScans(docs, new Set(), signal);
  const gutenbergId = docs.flatMap((d) => d.id_project_gutenberg ?? [])[0];
  const link: FullTextCandidate[] =
    clean.length === 0 && gutenbergId
      ? [
          {
            id: `gutenberg-link:${gutenbergId}`,
            provider: "gutenberg-link",
            label: "Project Gutenberg (download the text there, then upload it here)",
            url: `https://www.gutenberg.org/ebooks/${encodeURIComponent(gutenbergId)}`,
            kind: "link",
            quality: "clean",
          },
        ]
      : [];
  return [...clean, ...scans, ...link];
}

export async function downloadFullText(candidate: FullTextCandidate, options: ImportOptions = {}): Promise<DownloadedText> {
  if (candidate.kind !== "download") {
    throw new AppError("unknown", "This copy can't be downloaded here. Open the link, download the file, then upload it.");
  }
  const { text } = await fetchText(candidate.url, {
    signal: options.signal,
    maxBytes: MAX_DOWNLOAD_BYTES,
    timeoutMs: DOWNLOAD_TIMEOUT_MS,
    onProgress: (fraction) => options.onProgress?.({ stage: "Downloading", fraction }),
  });
  if (text.trim() === "") throw new AppError("no-text", "The downloaded copy was empty. Try another copy or upload your own file.");
  return { text, source: candidate.quality === "clean" ? "gutenberg" : "ocr", sourceUrl: candidate.url };
}
