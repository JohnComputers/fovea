import { useEffect, useState } from "react";
import { getBook, getBookContent, markOpened } from "@/lib/db/books";
import { loadProgress } from "@/lib/db/reading";
import { errorMessage } from "@/lib/errors";
import { initialWpmForNewBook } from "@/lib/settings";
import type { Book, Progress } from "@/lib/types";
import { tokenizeChapters, type TokenizedBook } from "./engine/tokenize";

export type ReaderBookState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "no-text"; book: Book }
  | { status: "error"; message: string }
  | { status: "ready"; book: Book; tokenized: TokenizedBook; progress: Progress };

function freshProgress(bookId: string): Progress {
  return {
    bookId,
    wordIndex: 0,
    chapterIndex: 0,
    wpm: initialWpmForNewBook(),
    percent: 0,
    totalReadingMs: 0,
    completed: false,
    updatedAt: Date.now(),
  };
}

async function loadReaderBook(bookId: string): Promise<ReaderBookState> {
  const book = bookId ? await getBook(bookId) : undefined;
  if (!book) return { status: "missing" };
  const content = await getBookContent(bookId);
  const tokenized = content ? tokenizeChapters(content.chapters) : null;
  if (!tokenized || tokenized.words.length === 0) return { status: "no-text", book };
  const progress = (await loadProgress(bookId)) ?? freshProgress(bookId);
  await markOpened(bookId);
  return { status: "ready", book, tokenized, progress };
}

/** Loads a book once for reading. Give the component a key per book to load another one. */
export function useReaderBook(bookId: string): ReaderBookState {
  const [state, setState] = useState<ReaderBookState>({ status: "loading" });

  useEffect(() => {
    let isCancelled = false;
    loadReaderBook(bookId).then(
      (next) => {
        if (!isCancelled) setState(next);
      },
      (error: unknown) => {
        if (!isCancelled) setState({ status: "error", message: errorMessage(error) });
      },
    );
    return () => {
      isCancelled = true;
    };
  }, [bookId]);

  return state;
}
