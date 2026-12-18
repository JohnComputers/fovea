"use client";

import { ArrowLeft, ArrowRight, Camera, ImagePlus, ScanText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { Notice, ProgressBar, Spinner } from "@/components/ui/Feedback";
import { createOcrEngine, ocrPagesToBook } from "@/features/import/ocr";
import type { ImportProgress, ParsedBook } from "@/features/import/types";
import type { BookMetadataInput } from "@/lib/db/books";
import { AppError, toAppError } from "@/lib/errors";
import { countWords, newId } from "@/lib/text";
import { ReviewImport } from "./ReviewImport";
import type { SaveTarget } from "./saveBook";

const MAX_PAGES = 300;

interface PagePhoto {
  id: string;
  file: File;
}

type Step =
  | { kind: "collect"; error?: AppError }
  | { kind: "reading"; progress: ImportProgress | null }
  | { kind: "review"; parsed: ParsedBook; metadata: BookMetadataInput };

function PageThumb({ file, label }: { file: File; label: string }) {
  const imageRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- a local photo shown through a blob URL; next/image can't load those
  return <img ref={imageRef} alt={label} className="aspect-[3/4] w-full rounded-xl bg-surface-2 object-cover" />;
}

/** Photograph pages (or pick photos); the text is read on this device and turned into a book. */
export function PagesPanel({ target }: { target: SaveTarget }) {
  const abortRef = useRef<AbortController | null>(null);
  const [pages, setPages] = useState<PagePhoto[]>([]);
  const [step, setStep] = useState<Step>({ kind: "collect" });
  const existingTitle = target.kind === "new" ? undefined : target.book.title;

  useEffect(() => () => abortRef.current?.abort(), []);

  const addFiles = (files: FileList | null) => {
    const images = Array.from(files ?? []).filter((file) => file.type.startsWith("image/"));
    setPages((current) => [...current, ...images.map((file) => ({ id: newId(), file }))].slice(0, MAX_PAGES));
  };

  const move = (index: number, delta: number) =>
    setPages((current) => {
      const next = [...current];
      const [page] = next.splice(index, 1);
      next.splice(index + delta, 0, page);
      return next;
    });

  const read = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStep({ kind: "reading", progress: null });
    const report = (progress: ImportProgress) => {
      if (!controller.signal.aborted) setStep({ kind: "reading", progress });
    };
    try {
      const engine = await createOcrEngine(report);
      const results: Array<{ text: string; confidence: number }> = [];
      try {
        for (const [index, page] of pages.entries()) {
          report({ stage: `Reading page ${index + 1} of ${pages.length}`, fraction: index / pages.length });
          results.push(await engine.recognize(page.file, controller.signal));
        }
      } finally {
        await engine.terminate();
      }
      const parsed = ocrPagesToBook(results, { title: existingTitle, continuesBook: target.kind === "append" });
      if (countWords(parsed.chapters) === 0) {
        throw new AppError("ocr-failed", "No readable text was found in these photos.");
      }
      setStep({
        kind: "review",
        parsed,
        metadata: { ...parsed.metadata, title: parsed.metadata.title ?? "", authors: [], source: "ocr", sourceDetail: `${pages.length} scanned pages` },
      });
    } catch (error) {
      const appError = toAppError(error);
      setStep({ kind: "collect", error: appError.code === "aborted" ? undefined : appError });
    }
  };

  if (step.kind === "review") {
    return <ReviewImport parsed={step.parsed} metadata={step.metadata} target={target} onCancel={() => setStep({ kind: "collect" })} />;
  }

  if (step.kind === "reading") {
    const { progress } = step;
    return (
      <div className="rounded-3xl bg-surface p-6 shadow-card" aria-busy="true">
        <div className="flex items-center gap-3">
          <Spinner className="size-5 text-accent" />
          <p className="font-medium">Reading your pages</p>
        </div>
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {progress?.stage ?? "Starting text recognition…"}
        </p>
        {progress?.fraction != null && <ProgressBar value={progress.fraction * 100} label={progress.stage} className="mt-3" />}
        <p className="mt-3 text-sm text-muted">The first time, Fovea loads its text recognition data, which can take a moment. Keep this screen open.</p>
        <Button variant="secondary" className="mt-5" onClick={() => abortRef.current?.abort()}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {step.error && (
        <Notice title="The pages couldn't be read">
          {step.error.message} Lay each page flat in good light, fill the frame with it and hold the camera steady.
        </Notice>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-3xl bg-accent p-5 text-center text-bg shadow-card">
          <Camera aria-hidden className="size-7" />
          <span className="mt-2 font-semibold">Take a photo</span>
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }} />
        </label>
        <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-3xl bg-surface p-5 text-center shadow-card hover:bg-surface-2">
          <ImagePlus aria-hidden className="size-7 text-accent" />
          <span className="mt-2 font-semibold">Choose photos</span>
          <input type="file" accept="image/*" multiple className="sr-only" onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }} />
        </label>
      </div>
      <p className="text-sm text-muted">
        Add pages in reading order. Lay each page flat in good light and fill the frame. Text is recognised on this device; photos are not uploaded.
      </p>

      {pages.length > 0 && (
        <>
          <ol className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {pages.map((page, index) => (
              <li key={page.id} className="relative">
                <PageThumb file={page.file} label={`Page ${index + 1}`} />
                <span className="absolute top-1.5 left-1.5 rounded-full bg-bg/90 px-2 text-xs font-semibold">{index + 1}</span>
                <div className="mt-1 flex justify-between">
                  <IconButton label={`Move page ${index + 1} earlier`} size="sm" disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowLeft aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`Remove page ${index + 1}`} size="sm" onClick={() => setPages((current) => current.filter((item) => item.id !== page.id))}>
                    <X aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`Move page ${index + 1} later`} size="sm" disabled={index === pages.length - 1} onClick={() => move(index, 1)}>
                    <ArrowRight aria-hidden className="size-4" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ol>
          <Button size="lg" className="w-full sm:w-auto" onClick={() => void read()}>
            <ScanText aria-hidden className="size-5" />
            Read {pages.length === 1 ? "1 page" : `${pages.length} pages`}
          </Button>
        </>
      )}
    </div>
  );
}
