import { parseText } from "@/features/import/txt";
import { createBook, findDuplicate } from "@/lib/db/books";
import { withBase } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { initialWpmForNewBook } from "@/lib/settings";

const SAMPLE_FLAG = "fovea:sample-imported";
const SAMPLE_URL = "/samples/alice.txt";
const SAMPLE_TITLE = "Alice's Adventures in Wonderland";
const SAMPLE_AUTHORS = ["Lewis Carroll"];

/** Adds the bundled public-domain sample book (Project Gutenberg #11). Returns its id. */
export async function importSampleBook(): Promise<string> {
  const existing = await findDuplicate({ title: SAMPLE_TITLE, authors: SAMPLE_AUTHORS });
  if (existing) return existing.id;
  const response = await fetch(withBase(SAMPLE_URL));
  if (!response.ok) throw new AppError("network", "The sample book couldn't be loaded. Check your connection and try again.");
  const parsed = parseText(await response.text(), "gutenberg", { title: SAMPLE_TITLE, authors: SAMPLE_AUTHORS });
  return createBook({
    metadata: {
      title: SAMPLE_TITLE,
      authors: SAMPLE_AUTHORS,
      publishedDate: "1865",
      language: "en",
      source: "sample",
      sourceDetail: "Project Gutenberg eBook #11 (public domain)",
      sourceUrl: "https://www.gutenberg.org/ebooks/11",
    },
    chapters: parsed.chapters,
    initialWpm: initialWpmForNewBook(),
  });
}

/** After "delete all data" the user wants an empty library, not the sample back. */
export function skipFirstRunSample(): void {
  localStorage.setItem(SAMPLE_FLAG, "1");
}

/** On the very first visit, adds the sample so there is something to read straight away. */
export async function importSampleOnFirstRun(): Promise<void> {
  if (localStorage.getItem(SAMPLE_FLAG)) return;
  localStorage.setItem(SAMPLE_FLAG, "1");
  try {
    await importSampleBook();
  } catch {
    // Not fatal: the library offers the sample again; clearing the flag retries on the next visit.
    localStorage.removeItem(SAMPLE_FLAG);
  }
}
