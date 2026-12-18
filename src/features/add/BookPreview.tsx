"use client";

import { ArrowLeft, Camera, Download, ExternalLink, FileUp, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookCover } from "@/components/BookCover";
import { Button, ButtonLink, buttonClass } from "@/components/ui/Button";
import { Notice, ProgressBar, Spinner } from "@/components/ui/Feedback";
import { Card, SectionTitle } from "@/components/ui/Page";
import { toast } from "@/components/ui/Toast";
import { downloadFullText, findFullText } from "@/features/import/fulltext";
import { parseText } from "@/features/import/txt";
import type { BookSearchResult, FullTextCandidate, ImportProgress, ParsedBook } from "@/features/import/types";
import { findDuplicate, type BookMetadataInput } from "@/lib/db/books";
import { AppError, toAppError } from "@/lib/errors";
import { formatBytes, joinAuthors } from "@/lib/format";
import { countWords } from "@/lib/text";
import type { Book } from "@/lib/types";
import { ReviewImport } from "./ReviewImport";
import { addHref, saveMetadataOnly, type SaveTarget } from "./saveBook";

type CopySearch = { kind: "searching" } | { kind: "failed"; error: AppError } | { kind: "done"; candidates: FullTextCandidate[] };

type CopyFetch =
  | { kind: "idle" }
  | { kind: "downloading"; id: string; progress: ImportProgress | null }
  | { kind: "failed"; error: AppError }
  | { kind: "review"; parsed: ParsedBook; metadata: BookMetadataInput };

type BookPreviewProps = {
  result: BookSearchResult;
  target: SaveTarget;
  onBack?: () => void;
  backLabel?: string;
};

/** A found book: its details, a search for a free legal copy of its text, and ways to add it without one. */
export function BookPreview({ result, target, onBack, backLabel = "Back" }: BookPreviewProps) {
  const router = useRouter();
  const { metadata, openLibraryWorkKey } = result;
  const downloadRef = useRef<AbortController | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copySearch, setCopySearch] = useState<CopySearch>({ kind: "searching" });
  const [copyFetch, setCopyFetch] = useState<CopyFetch>({ kind: "idle" });
  const [duplicate, setDuplicate] = useState<Book | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const existingId = target.kind === "new" ? null : target.book.id;

  useEffect(() => {
    const controller = new AbortController();
    const query = { title: metadata.title, authors: metadata.authors, isbn13: metadata.isbn13, openLibraryWorkKey };
    findFullText(query, { signal: controller.signal }).then(
      (candidates) => {
        if (!controller.signal.aborted) setCopySearch({ kind: "done", candidates });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setCopySearch({ kind: "failed", error: toAppError(error) });
      },
    );
    return () => controller.abort();
  }, [metadata, openLibraryWorkKey, attempt]);

  useEffect(() => {
    if (existingId) return;
    let isCancelled = false;
    findDuplicate({ isbn13: metadata.isbn13, title: metadata.title, authors: metadata.authors }).then(
      (found) => {
        if (!isCancelled) setDuplicate(found ?? null);
      },
      () => undefined, // a failed duplicate check must not block adding the book
    );
    return () => {
      isCancelled = true;
    };
  }, [existingId, metadata]);

  useEffect(() => () => downloadRef.current?.abort(), []);

  const retrySearch = () => {
    setCopySearch({ kind: "searching" });
    setAttempt((count) => count + 1);
  };

  const handleDownload = async (candidate: FullTextCandidate) => {
    const controller = new AbortController();
    downloadRef.current = controller;
    setCopyFetch({ kind: "downloading", id: candidate.id, progress: null });
    try {
      const copy = await downloadFullText(candidate, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (!controller.signal.aborted) setCopyFetch({ kind: "downloading", id: candidate.id, progress });
        },
      });
      const parsed = parseText(copy.text, copy.source, { title: metadata.title, authors: metadata.authors });
      if (countWords(parsed.chapters) === 0) throw new AppError("no-text", "This copy has no readable text.");
      setCopyFetch({
        kind: "review",
        parsed,
        metadata: {
          ...metadata,
          language: metadata.language ?? parsed.metadata.language,
          source: candidate.provider === "archive-gutenberg" ? "gutenberg" : "archive",
          sourceDetail: candidate.label,
          sourceUrl: copy.sourceUrl,
        },
      });
    } catch (error) {
      const appError = toAppError(error);
      setCopyFetch(appError.code === "aborted" ? { kind: "idle" } : { kind: "failed", error: appError });
    }
  };

  const addWithoutText = async (next?: "upload" | "pages") => {
    setIsSaving(true);
    try {
      const id = await saveMetadataOnly(result);
      toast(`Added ${metadata.title}`, { tone: "success" });
      router.push(next ? addHref(next, id) : `/book/?id=${encodeURIComponent(id)}`);
    } catch (error) {
      toast(toAppError(error).message, { tone: "error" });
      setIsSaving(false);
    }
  };

  if (copyFetch.kind === "review") {
    return (
      <ReviewImport parsed={copyFetch.parsed} metadata={copyFetch.metadata} target={target} onCancel={() => setCopyFetch({ kind: "idle" })} />
    );
  }

  const facts = [
    metadata.publishedDate && `Published ${metadata.publishedDate.slice(0, 4)}`,
    metadata.publisher,
    metadata.pageCount && `${metadata.pageCount} pages`,
    metadata.isbn13 && `ISBN ${metadata.isbn13}`,
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      {onBack && (
        <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
          <ArrowLeft aria-hidden className="size-4" />
          {backLabel}
        </Button>
      )}
      {duplicate && (
        <Notice
          tone="warning"
          title="This book is already in your library"
          actions={
            <ButtonLink href={`/book/?id=${encodeURIComponent(duplicate.id)}`} size="sm" variant="secondary">
              Open it
            </ButtonLink>
          }
        >
          You can still add it again as a separate copy.
        </Notice>
      )}

      <Card>
        <div className="flex gap-4 sm:gap-6">
          <BookCover
            book={{ id: result.key, title: metadata.title, authors: metadata.authors, coverUrl: metadata.coverUrl }}
            className="w-24 shrink-0 sm:w-32"
          />
          <div className="min-w-0">
            <h2 className="text-xl font-semibold tracking-tight">{metadata.title}</h2>
            {metadata.authors.length > 0 && <p className="mt-1 text-muted">{joinAuthors(metadata.authors)}</p>}
            {facts.length > 0 && <p className="mt-2 text-sm text-muted">{facts.join(" · ")}</p>}
          </div>
        </div>
        {metadata.description && <p className="mt-4 line-clamp-6 text-[15px] leading-relaxed text-muted">{metadata.description}</p>}
      </Card>

      <Card>
        <SectionTitle>The book&apos;s text</SectionTitle>
        {copySearch.kind === "searching" && (
          <p className="flex items-center gap-3 text-[15px] text-muted" aria-live="polite">
            <Spinner className="size-5 text-accent" />
            Looking for a free, legal copy of the full text…
          </p>
        )}
        {copySearch.kind === "failed" && (
          <Notice
            title="Couldn't look for a free copy"
            actions={
              <Button size="sm" onClick={retrySearch}>
                Try again
              </Button>
            }
          >
            {copySearch.error.message}
          </Notice>
        )}
        {copySearch.kind === "done" && (
          <CopyList
            candidates={copySearch.candidates}
            copyFetch={copyFetch}
            onDownload={(candidate) => void handleDownload(candidate)}
            onCancel={() => downloadRef.current?.abort()}
          />
        )}
      </Card>

      <Card>
        <SectionTitle>{existingId ? "Use your own copy" : "Add it without the text"}</SectionTitle>
        <p className="-mt-2 mb-4 text-[15px] text-muted">
          {existingId
            ? "Upload a PDF, EPUB or TXT copy you own, or photograph its pages."
            : "Add the book to your library now, then upload a copy you own or scan its pages whenever you like."}
        </p>
        <div className="flex flex-wrap gap-2">
          {existingId ? (
            <>
              <ButtonLink href={addHref("upload", existingId)} size="sm" variant="secondary">
                <FileUp aria-hidden className="size-4" />
                Upload your copy
              </ButtonLink>
              <ButtonLink href={addHref("pages", existingId)} size="sm" variant="secondary">
                <Camera aria-hidden className="size-4" />
                Scan pages
              </ButtonLink>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" disabled={isSaving} onClick={() => void addWithoutText()}>
                <Plus aria-hidden className="size-4" />
                Add to library
              </Button>
              <Button size="sm" variant="secondary" disabled={isSaving} onClick={() => void addWithoutText("upload")}>
                <FileUp aria-hidden className="size-4" />
                Add and upload my copy
              </Button>
              <Button size="sm" variant="secondary" disabled={isSaving} onClick={() => void addWithoutText("pages")}>
                <Camera aria-hidden className="size-4" />
                Add and scan pages
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

type CopyListProps = {
  candidates: readonly FullTextCandidate[];
  copyFetch: CopyFetch;
  onDownload: (candidate: FullTextCandidate) => void;
  onCancel: () => void;
};

function CopyList({ candidates, copyFetch, onDownload, onCancel }: CopyListProps) {
  if (candidates.length === 0) {
    return (
      <p className="text-[15px] text-muted">
        No free copy was found. The book is probably still in copyright, so its text isn&apos;t freely available. You can upload a copy you own
        or scan its pages instead.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {candidates.map((candidate) => (
          <li key={candidate.id} className="rounded-2xl bg-surface-2 p-4">
            <p className="font-medium">{candidate.label}</p>
            <p className="mt-0.5 text-sm text-muted">
              {candidate.quality === "clean" ? "Proofread text" : "Machine-read from a scan, so it may contain errors"}
              {candidate.sizeBytes ? ` · ${formatBytes(candidate.sizeBytes)}` : ""}
            </p>
            {candidate.kind === "link" ? (
              <>
                <p className="mt-2 text-sm text-muted">
                  It can&apos;t be downloaded from here. Open it, download the &ldquo;Plain Text UTF-8&rdquo; file, then upload that file.
                </p>
                <a href={candidate.url} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm", "mt-3")}>
                  Open the download page
                  <ExternalLink aria-hidden className="size-4" />
                </a>
              </>
            ) : copyFetch.kind === "downloading" && copyFetch.id === candidate.id ? (
              <div className="mt-3" aria-live="polite">
                <p className="text-sm text-muted">{copyFetch.progress?.stage ?? "Downloading"}…</p>
                {copyFetch.progress?.fraction != null && (
                  <ProgressBar value={copyFetch.progress.fraction * 100} label="Download progress" className="mt-2" />
                )}
                <Button size="sm" variant="secondary" className="mt-3" onClick={onCancel}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button size="sm" className="mt-3" disabled={copyFetch.kind === "downloading"} onClick={() => onDownload(candidate)}>
                <Download aria-hidden className="size-4" />
                Use this copy
              </Button>
            )}
          </li>
        ))}
      </ul>
      {copyFetch.kind === "failed" && (
        <Notice title="The copy couldn't be downloaded">{copyFetch.error.message} Try another copy, or upload your own.</Notice>
      )}
    </div>
  );
}
