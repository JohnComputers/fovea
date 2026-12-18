"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BookCover } from "@/components/BookCover";
import { Button, ButtonLink } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Controls";
import { Notice, Spinner } from "@/components/ui/Feedback";
import { BarcodeScanner } from "@/features/import/BarcodeScanner";
import { normalizeIsbn } from "@/features/import/isbn";
import { lookupIsbn, searchBooks } from "@/features/import/metadata";
import type { BookSearchResult } from "@/features/import/types";
import { toAppError, type AppError } from "@/lib/errors";
import { joinAuthors } from "@/lib/format";
import { BookPreview } from "./BookPreview";
import { addHref, type SaveTarget } from "./saveBook";

type Step =
  | { kind: "input"; error?: string }
  | { kind: "busy"; label: string }
  | { kind: "failed"; error: AppError; retry: () => void }
  | { kind: "not-found"; isbn13: string }
  | { kind: "results"; query: string; results: BookSearchResult[] }
  | { kind: "found"; result: BookSearchResult; back: Step };

type LookupPanelProps = { method: "scan" | "isbn" | "search"; target: SaveTarget };

/** Finds a book by barcode, ISBN or title/author, then shows it in BookPreview. */
export function LookupPanel({ method, target }: LookupPanelProps) {
  const router = useRouter();
  const abortRef = useRef<AbortController | null>(null);
  const [step, setStep] = useState<Step>({ kind: "input" });
  const [query, setQuery] = useState("");
  const isScan = method === "scan";

  useEffect(() => () => abortRef.current?.abort(), []);

  const run = <T,>(label: string, task: (signal: AbortSignal) => Promise<T>, next: (value: T) => Step) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStep({ kind: "busy", label });
    task(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setStep(next(value));
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setStep({ kind: "failed", error: toAppError(error), retry: () => run(label, task, next) });
      },
    );
  };

  const lookup = (isbn13: string) =>
    run("Looking up the book", (signal) => lookupIsbn(isbn13, { signal }), (result): Step =>
      result ? { kind: "found", result, back: { kind: "input" } } : { kind: "not-found", isbn13 },
    );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (method === "search") {
      if (text.length < 2) setStep({ kind: "input", error: "Type at least two letters of the title or the author's name." });
      else run("Searching", (signal) => searchBooks(text, { signal }), (results): Step => ({ kind: "results", query: text, results }));
      return;
    }
    const isbn13 = normalizeIsbn(text);
    if (isbn13) lookup(isbn13);
    else setStep({ kind: "input", error: "That isn't a valid ISBN. An ISBN has 10 or 13 digits (the last can be an X); check for a typo." });
  };

  if (step.kind === "found") {
    const backLabel = step.back.kind === "results" ? "Back to the results" : isScan ? "Scan another book" : "Look up another ISBN";
    return <BookPreview result={step.result} target={target} onBack={() => setStep(step.back)} backLabel={backLabel} />;
  }

  return (
    <div className="space-y-4">
      {isScan ? (
        step.kind === "input" && <BarcodeScanner onDetected={lookup} onEnterIsbnInstead={() => router.replace(addHref("isbn"))} />
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <TextField
            label={method === "search" ? "Title, author or both" : "ISBN"}
            hint={method === "isbn" ? "On the back cover above the barcode, or on the copyright page." : undefined}
            placeholder={method === "search" ? "e.g. Pride and Prejudice Austen" : "e.g. 978-0-14-143951-8"}
            value={query}
            error={step.kind === "input" ? step.error : undefined}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button type="submit" className="w-full sm:w-auto" disabled={step.kind === "busy"}>
            <Search aria-hidden className="size-4" />
            {method === "search" ? "Search" : "Look up"}
          </Button>
        </form>
      )}

      {step.kind === "busy" && (
        <p className="flex items-center gap-3 rounded-3xl bg-surface p-5 text-muted shadow-card" aria-live="polite">
          <Spinner className="size-5 text-accent" />
          {step.label}…
        </p>
      )}
      {step.kind === "failed" && (
        <Notice
          title="The lookup didn't work"
          actions={
            <>
              <Button size="sm" onClick={step.retry}>
                Try again
              </Button>
              <ButtonLink href={addHref("upload")} size="sm" variant="secondary">
                Upload a file instead
              </ButtonLink>
            </>
          }
        >
          {step.error.message}
        </Notice>
      )}
      {step.kind === "not-found" && (
        <Notice
          tone="warning"
          title="This ISBN isn't in the book databases"
          actions={
            <>
              <Button size="sm" onClick={() => setStep({ kind: "input" })}>
                {isScan ? "Scan again" : "Try another ISBN"}
              </Button>
              <ButtonLink href={addHref("search")} size="sm" variant="secondary">
                Search by title
              </ButtonLink>
              <ButtonLink href={addHref("upload")} size="sm" variant="secondary">
                Upload a file
              </ButtonLink>
            </>
          }
        >
          Neither Open Library nor Google Books knows ISBN {step.isbn13}. Check that it&apos;s the book&apos;s barcode (it starts with 978 or
          979), search by title instead, or upload your own copy.
        </Notice>
      )}
      {step.kind === "results" && (
        <SearchResults query={step.query} results={step.results} onPick={(result) => setStep({ kind: "found", result, back: step })} />
      )}
    </div>
  );
}

type SearchResultsProps = { query: string; results: readonly BookSearchResult[]; onPick: (result: BookSearchResult) => void };

function SearchResults({ query, results, onPick }: SearchResultsProps) {
  if (results.length === 0) {
    return (
      <Notice
        tone="info"
        title={`Nothing found for “${query}”`}
        actions={
          <ButtonLink href={addHref("upload")} size="sm" variant="secondary">
            Upload a file
          </ButtonLink>
        }
      >
        Check the spelling, use fewer words, or search for the author&apos;s surname. You can also upload your own copy.
      </Notice>
    );
  }
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface shadow-card" aria-label={`Results for ${query}`}>
      {results.map((result) => {
        const { title, authors, coverUrl, publishedDate } = result.metadata;
        const byline = [joinAuthors(authors), publishedDate?.slice(0, 4)].filter(Boolean).join(" · ");
        return (
          <li key={result.key}>
            <button type="button" onClick={() => onPick(result)} className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-surface-2">
              <BookCover book={{ id: result.key, title, authors, coverUrl }} className="w-12 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{title}</span>
                {byline && <span className="mt-0.5 block text-sm text-muted">{byline}</span>}
                {result.mayHaveFullText && <span className="mt-1 block text-xs font-medium text-success">A free copy may be available</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
