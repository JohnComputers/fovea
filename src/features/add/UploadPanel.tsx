"use client";

import { Camera, FileUp, ScanText } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Notice, ProgressBar, Spinner } from "@/components/ui/Feedback";
import { importFile } from "@/features/import/importFile";
import { createOcrEngine, ocrPagesToBook } from "@/features/import/ocr";
import { renderPdfPages } from "@/features/import/pdf";
import type { ImportProgress, ParsedBook } from "@/features/import/types";
import type { BookMetadataInput } from "@/lib/db/books";
import { AppError, toAppError } from "@/lib/errors";
import { formatDuration } from "@/lib/format";
import { countWords } from "@/lib/text";
import { ReviewImport } from "./ReviewImport";
import { titleFromFileName, type SaveTarget } from "./saveBook";

const ACCEPT = ".pdf,.epub,.txt,application/pdf,application/epub+zip,text/plain";
/** Rough on-device text recognition speed, for the time estimate shown before starting. */
const OCR_SECONDS_PER_PAGE = 6;

type Step =
  | { kind: "choose" }
  | { kind: "working"; label: string; progress: ImportProgress | null }
  | { kind: "error"; error: AppError; file: File }
  | { kind: "review"; parsed: ParsedBook; metadata: BookMetadataInput };

function metadataFor(parsed: ParsedBook, file: File, isScan: boolean): BookMetadataInput {
  return {
    ...parsed.metadata,
    title: parsed.metadata.title || titleFromFileName(file.name) || "Untitled",
    authors: parsed.metadata.authors ?? [],
    source: isScan ? "ocr" : (parsed.metadata.source ?? "txt"),
    sourceDetail: parsed.metadata.sourceDetail ?? file.name,
  };
}

/** Reads a scanned (image-only) PDF with on-device text recognition. */
async function recognizePdf(file: File, signal: AbortSignal, onProgress: (progress: ImportProgress) => void): Promise<ParsedBook> {
  const engine = await createOcrEngine(onProgress);
  try {
    const pages: Array<{ text: string; confidence: number }> = [];
    await renderPdfPages(file, {
      signal,
      onPage: async ({ image, pageNumber, pageCount }) => {
        onProgress({ stage: `Reading page ${pageNumber} of ${pageCount}`, fraction: (pageNumber - 1) / pageCount });
        pages.push(await engine.recognize(image, signal));
      },
    });
    const parsed = ocrPagesToBook(pages, { title: titleFromFileName(file.name) });
    if (countWords(parsed.chapters) === 0) {
      throw new AppError("ocr-failed", "No readable text was found on these pages. If the scan is blurry or very small, try photographing the pages instead.");
    }
    return parsed;
  } finally {
    await engine.terminate();
  }
}

export function UploadPanel({ target, pagesHref }: { target: SaveTarget; pagesHref: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => () => abortRef.current?.abort(), []);

  const run = async (file: File, label: string, task: (signal: AbortSignal, onProgress: (progress: ImportProgress) => void) => Promise<ParsedBook>, isScan: boolean) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStep({ kind: "working", label, progress: null });
    try {
      const parsed = await task(controller.signal, (progress) => {
        if (!controller.signal.aborted) setStep({ kind: "working", label, progress });
      });
      setStep({ kind: "review", parsed, metadata: metadataFor(parsed, file, isScan) });
    } catch (error) {
      const appError = toAppError(error);
      setStep(appError.code === "aborted" ? { kind: "choose" } : { kind: "error", error: appError, file });
    }
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    void run(file, `Importing ${file.name}`, (signal, onProgress) => importFile(file, { signal, onProgress }), false);
  };

  const readScannedPdf = (file: File) =>
    void run(file, "Reading the scanned pages", (signal, onProgress) => recognizePdf(file, signal, onProgress), true);

  const chooseAnother = () => {
    setStep({ kind: "choose" });
    inputRef.current?.click();
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    handleFile(event.dataTransfer.files[0]);
  };

  if (step.kind === "review") {
    return <ReviewImport parsed={step.parsed} metadata={step.metadata} target={target} onCancel={() => setStep({ kind: "choose" })} />;
  }

  if (step.kind === "working") {
    const { progress } = step;
    return (
      <div className="rounded-3xl bg-surface p-6 shadow-card" aria-busy="true">
        <div className="flex items-center gap-3">
          <Spinner className="size-5 text-accent" />
          <p className="min-w-0 flex-1 truncate font-medium">{step.label}</p>
        </div>
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {progress?.stage ?? "Starting…"}
        </p>
        {progress?.fraction != null && <ProgressBar value={progress.fraction * 100} label={progress.stage} className="mt-3" />}
        <Button variant="secondary" className="mt-5" onClick={() => abortRef.current?.abort()}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {step.kind === "error" && <ImportErrorNotice error={step.error} file={step.file} pagesHref={pagesHref} onChooseAnother={chooseAnother} onReadScan={readScannedPdf} />}
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed p-8 text-center transition-colors ${
          isDragging ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-accent"
        }`}
      >
        <FileUp aria-hidden className="size-10 text-accent" />
        <span className="mt-3 text-lg font-semibold">Choose a book file</span>
        <span className="mt-1 text-[15px] text-muted">PDF, EPUB or TXT, up to 200 MB. Copy-protected (DRM) books can&apos;t be read.</span>
        <span className="mt-1 hidden text-sm text-faint md:block">or drop it here</span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(event) => {
            handleFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      <p className="text-sm text-muted">The file is read on this device and never uploaded anywhere.</p>
    </div>
  );
}

type ImportErrorNoticeProps = {
  error: AppError;
  file: File;
  pagesHref: string;
  onChooseAnother: () => void;
  onReadScan: (file: File) => void;
};

function ImportErrorNotice({ error, file, pagesHref, onChooseAnother, onReadScan }: ImportErrorNoticeProps) {
  const chooseAnother = (
    <Button size="sm" variant="secondary" onClick={onChooseAnother}>
      <FileUp aria-hidden className="size-4" />
      Choose another file
    </Button>
  );
  const scanPages = (
    <ButtonLink href={pagesHref} size="sm" variant="secondary">
      <Camera aria-hidden className="size-4" />
      Scan pages instead
    </ButtonLink>
  );

  if (error.code === "image-only-pdf") {
    const pageCount = typeof error.details?.pageCount === "number" ? error.details.pageCount : null;
    return (
      <Notice
        tone="warning"
        title="This PDF is made of scanned images"
        actions={
          <>
            <Button size="sm" onClick={() => onReadScan(file)}>
              <ScanText aria-hidden className="size-4" />
              Read the pages with text recognition
            </Button>
            {chooseAnother}
          </>
        }
      >
        Fovea can read the text from the images on this device.
        {pageCount ? ` With ${pageCount} pages this takes about ${formatDuration(pageCount * OCR_SECONDS_PER_PAGE * 1000)}; keep this screen open.` : ""}{" "}
        Machine-read text can contain mistakes.
      </Notice>
    );
  }
  if (error.code === "storage-full") {
    return (
      <Notice
        title="Not enough storage space"
        actions={
          <ButtonLink href="/library/" size="sm" variant="secondary">
            Go to your library
          </ButtonLink>
        }
      >
        {error.message}
      </Notice>
    );
  }
  const hints: Partial<Record<AppError["code"], string>> = {
    "encrypted-pdf": "Remove the password first (for example, open it and print it to a new PDF), then try again.",
    drm: "Use a DRM-free copy of the book, or scan its pages instead.",
    "ocr-failed": "Try photographing the pages instead, in good light.",
    "no-text": "The file may only contain images. Try a different copy, or scan its pages.",
  };
  return (
    <Notice
      title="This file couldn't be imported"
      actions={
        <>
          {chooseAnother}
          {scanPages}
        </>
      }
    >
      {error.message} {hints[error.code] ?? ""}
    </Notice>
  );
}
