"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Controls";
import { Notice } from "@/components/ui/Feedback";
import { Card } from "@/components/ui/Page";
import { toast } from "@/components/ui/Toast";
import { parseAuthors } from "@/features/book/EditBookSheet";
import type { ParsedBook } from "@/features/import/types";
import { findDuplicate, type BookMetadataInput } from "@/lib/db/books";
import { toAppError, type AppError } from "@/lib/errors";
import { formatDuration, formatNumber, plural } from "@/lib/format";
import { initialWpmForNewBook } from "@/lib/settings";
import { contentHash, countWords } from "@/lib/text";
import type { Book } from "@/lib/types";
import { saveImported, type SaveTarget } from "./saveBook";

const PREVIEW_WORDS = 80;
const LISTED_CHAPTERS = 10;

const SAVE_LABELS: Record<SaveTarget["kind"], string> = {
  new: "Add to library",
  attach: "Save the text",
  replace: "Replace the text",
  append: "Add the pages",
};

function previewText(parsed: ParsedBook): string {
  const words: string[] = [];
  for (const chapter of parsed.chapters) {
    for (const paragraph of chapter.paragraphs) {
      words.push(...paragraph.split(" "));
      if (words.length >= PREVIEW_WORDS) return `${words.slice(0, PREVIEW_WORDS).join(" ")}…`;
    }
  }
  return words.join(" ");
}

type ReviewImportProps = {
  parsed: ParsedBook;
  /** The details to save with the text: from the file, or from the book found by search. */
  metadata: BookMetadataInput;
  target: SaveTarget;
  onCancel: () => void;
};

/** Shows what was extracted, so the user can check it is the right book and fix the title before saving. */
export function ReviewImport({ parsed, metadata, target, onCancel }: ReviewImportProps) {
  const router = useRouter();
  const [title, setTitle] = useState(metadata.title);
  const [authors, setAuthors] = useState(metadata.authors.join("; "));
  const [titleError, setTitleError] = useState<string>();
  const [duplicate, setDuplicate] = useState<Book | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const wordCount = countWords(parsed.chapters);
  const isNew = target.kind === "new";

  useEffect(() => {
    if (!isNew) return;
    let isCancelled = false;
    findDuplicate({ isbn13: metadata.isbn13, title: metadata.title, authors: metadata.authors, contentHash: contentHash(parsed.chapters) }).then(
      (found) => {
        if (!isCancelled) setDuplicate(found ?? null);
      },
      () => undefined, // a failed duplicate check must not block the import
    );
    return () => {
      isCancelled = true;
    };
  }, [isNew, metadata, parsed]);

  const save = async () => {
    const cleanTitle = title.replace(/\s+/g, " ").trim();
    if (isNew && !cleanTitle) {
      setTitleError("Give the book a title.");
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const details = isNew ? { ...metadata, title: cleanTitle, authors: parseAuthors(authors) } : metadata;
      const id = await saveImported(parsed, details, target);
      toast(isNew ? `Added ${cleanTitle}` : "Saved", { tone: "success" });
      router.push(`/book/?id=${encodeURIComponent(id)}`);
    } catch (saveError) {
      setError(toAppError(saveError));
      setIsSaving(false);
    }
  };

  const listed = parsed.chapters.slice(0, LISTED_CHAPTERS);

  return (
    <div className="space-y-4">
      {duplicate && (
        <Notice
          tone="warning"
          title="This book may already be in your library"
          actions={
            <ButtonLink href={`/book/?id=${encodeURIComponent(duplicate.id)}`} size="sm" variant="secondary">
              Open {duplicate.title}
            </ButtonLink>
          }
        >
          You can still add it as a separate copy.
        </Notice>
      )}
      {target.kind === "replace" && (
        <Notice tone="warning" title="Replacing the text starts the book over">
          Your reading position and bookmarks in {target.book.title} will be reset.
        </Notice>
      )}
      {parsed.warnings.length > 0 && (
        <Notice tone="info" title="Good to know">
          <ul className="list-disc space-y-1 pl-5">
            {parsed.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Notice>
      )}

      <Card>
        {isNew ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Title"
              value={title}
              error={titleError}
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleError(undefined);
              }}
            />
            <TextField label="Author" value={authors} hint="Separate several authors with a semicolon (;)." onChange={(event) => setAuthors(event.target.value)} />
          </div>
        ) : (
          <p className="font-semibold">{target.book.title}</p>
        )}
        <p className="mt-4 text-[15px] text-muted">
          {formatNumber(wordCount)} words · {plural(parsed.chapters.length, "chapter")} · about {formatDuration((wordCount / initialWpmForNewBook()) * 60_000)} at{" "}
          {initialWpmForNewBook()} WPM
        </p>
        <h3 className="mt-5 text-sm font-semibold">How the text begins</h3>
        <p className="mt-1 rounded-2xl bg-surface-2 p-4 font-serif text-[15px] leading-relaxed">{previewText(parsed)}</p>
        {parsed.chapters.length > 1 && (
          <>
            <h3 className="mt-5 text-sm font-semibold">Chapters</h3>
            <ol className="mt-1 list-decimal space-y-0.5 pl-6 text-[15px] text-muted">
              {listed.map((chapter, index) => (
                <li key={index}>{chapter.title || "Continued"}</li>
              ))}
            </ol>
            {parsed.chapters.length > LISTED_CHAPTERS && (
              <p className="mt-1 text-sm text-muted">and {plural(parsed.chapters.length - LISTED_CHAPTERS, "more chapter")}</p>
            )}
          </>
        )}
      </Card>

      {error && (
        <Notice
          title="The book couldn't be saved"
          actions={
            error.code === "storage-full" ? (
              <ButtonLink href="/library/" size="sm" variant="secondary">
                Go to your library
              </ButtonLink>
            ) : undefined
          }
        >
          {error.message}
        </Notice>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={isSaving}>
          Start over
        </Button>
        <Button onClick={() => void save()} disabled={isSaving || wordCount === 0}>
          <Check aria-hidden className="size-4" />
          {isSaving ? "Saving…" : SAVE_LABELS[target.kind]}
        </Button>
      </div>
    </div>
  );
}
