"use client";

import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Feedback";
import { Card, SectionTitle } from "@/components/ui/Page";
import { toast } from "@/components/ui/Toast";
import { db } from "@/lib/db/schema";
import { setWpmForAllBooks } from "@/lib/db/reading";
import { toAppError } from "@/lib/errors";
import { formatDuration, formatNumber, plural } from "@/lib/format";
import { updateSettings } from "@/lib/settings";
import type { Book, SpeedTestResult } from "@/lib/types";

const TYPICAL_NOVEL_WORDS = 80_000;

interface CurrentBook {
  book: Book;
  remainingWords: number;
}

/** The most recently opened book that has text and is not finished. */
async function findCurrentBook(): Promise<CurrentBook | null> {
  const recent = await db.books.orderBy("lastOpenedAt").reverse().toArray();
  for (const book of recent) {
    if (!book.hasText) continue;
    const progress = await db.progress.get(book.id);
    if (progress?.completed) continue;
    const percent = progress?.percent ?? 0;
    return { book, remainingWords: Math.round(book.wordCount * (1 - percent / 100)) };
  }
  return null;
}

const minutesToMs = (words: number, wpm: number): number => (words / wpm) * 60000;

interface ResultsStepProps {
  result: SpeedTestResult;
  saveError?: string;
  onRetake: () => void;
}

export function ResultsStep({ result, saveError, onRetake }: ResultsStepProps) {
  const [currentBook, setCurrentBook] = useState<CurrentBook | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const rsvpRounds = result.rounds.filter((round) => round.kind === "rsvp");
  const hasPass = rsvpRounds.some((round) => round.passed);
  const rec = result.recommendedWpm;

  useEffect(() => {
    let cancelled = false;
    findCurrentBook()
      .then((found) => {
        if (!cancelled) setCurrentBook(found);
      })
      .catch(() => {
        if (!cancelled) setCurrentBook(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyToAllBooks = async () => {
    setIsApplying(true);
    try {
      const count = await setWpmForAllBooks(rec);
      updateSettings({ defaultWpm: rec, recommendedWpm: rec });
      toast(`Applied to ${plural(count, "book")}`, { tone: "success" });
    } catch (error) {
      toast(toAppError(error).message, { tone: "error" });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="space-y-5">
      {saveError && (
        <Notice tone="warning" title="This result wasn't saved">
          {saveError} You can still use the numbers below.
        </Notice>
      )}
      {!hasPass && (
        <Notice tone="info" title="Comprehension stayed under 80% even at the slowest speed">
          That can happen when you are tired or distracted. Traditional reading may suit you better for now, or retake the test later when
          you feel fresh.
        </Notice>
      )}

      {hasPass && (
        <Card className="text-center">
          <p className="text-sm font-medium text-muted">Recommended speed</p>
          <p className="mt-1 text-6xl font-semibold tracking-tight text-accent tabular-nums">{formatNumber(rec)}</p>
          <p className="text-[15px] text-muted">words per minute</p>
        </Card>
      )}

      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Maximum tested" value={`${formatNumber(result.maxTestedWpm)} WPM`} />
        <Stat label="Comprehension accuracy" value={`${Math.round(result.accuracy * 100)}%`} />
        {hasPass && <Stat label="Comfortable range" value={`${formatNumber(result.comfortableMin)}–${formatNumber(result.comfortableMax)} WPM`} />}
        {result.baselineWpm !== undefined && <Stat label="Your normal reading speed" value={`${formatNumber(result.baselineWpm)} WPM`} />}
      </dl>

      {hasPass && (
        <Card>
          <SectionTitle>Estimated reading time at {formatNumber(rec)} WPM</SectionTitle>
          <ul className="space-y-2 text-[15px]">
            <li>
              {currentBook ? (
                <>
                  <span className="font-semibold">{formatDuration(minutesToMs(currentBook.remainingWords, rec))}</span> left in{" "}
                  <span className="italic">{currentBook.book.title}</span> ({formatNumber(currentBook.remainingWords)} words to go)
                </>
              ) : (
                <span className="text-muted">Open a book to see how long it would take you.</span>
              )}
            </li>
            <li>
              <span className="font-semibold">{formatDuration(minutesToMs(TYPICAL_NOVEL_WORDS, rec))}</span> for a typical{" "}
              {formatNumber(TYPICAL_NOVEL_WORDS)}-word novel
            </li>
          </ul>
        </Card>
      )}

      <Card>
        <SectionTitle>Round by round</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[15px]">
            <caption className="sr-only">Speed, score and result of each round</caption>
            <thead className="text-sm text-muted">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Speed
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Score
                </th>
                <th scope="col" className="py-2 font-medium">
                  Result
                </th>
              </tr>
            </thead>
            <tbody>
              {result.rounds.map((round, index) => (
                <tr key={`${round.passageId}-${index}`} className="border-t border-line">
                  <td className="py-2 pr-3">
                    {formatNumber(round.wpm)} WPM{round.kind === "baseline" ? " (normal reading)" : ""}
                  </td>
                  <td className="py-2 pr-3">
                    {round.correct} of {round.total}
                  </td>
                  <td className={`py-2 font-medium ${round.passed ? "text-success" : "text-warning"}`}>{round.passed ? "Passed" : "Not passed"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {hasPass && (
          <Button size="lg" onClick={applyToAllBooks} disabled={isApplying}>
            Use {formatNumber(rec)} WPM for all my books
          </Button>
        )}
        <Button size="lg" variant="secondary" onClick={onRetake}>
          Retake test
        </Button>
        <ButtonLink size="lg" variant="ghost" href="/stats/">
          Back to statistics
        </ButtonLink>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface p-4 shadow-card">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold">{value}</dd>
    </div>
  );
}
