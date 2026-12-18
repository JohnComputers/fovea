"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Gauge, Zap } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/BookCover";
import { Logo } from "@/components/Logo";
import { ButtonLink } from "@/components/ui/Button";
import { ProgressBar, Spinner } from "@/components/ui/Feedback";
import { Card, Page, SectionTitle } from "@/components/ui/Page";
import { EmptyLibrary } from "@/features/library/LibraryScreen";
import { pickCurrentBook, readingState, timeLeftMs, useLibraryEntries, type LibraryEntry } from "@/features/library/useLibrary";
import { readerHref } from "@/features/reader/ReaderScreen";
import { db } from "@/lib/db/schema";
import { formatDuration, formatNumber, joinAuthors, localDay } from "@/lib/format";
import { useSettings } from "@/lib/settings";

const RECENT_LIMIT = 10;

export function HomeScreen() {
  const entries = useLibraryEntries();
  const today = useLiveQuery(async () => {
    const sessions = await db.sessions.where("day").equals(localDay(Date.now())).toArray();
    return {
      activeMs: sessions.reduce((sum, session) => sum + session.activeMs, 0),
      words: sessions.reduce((sum, session) => sum + session.wordsRead, 0),
    };
  }, []);

  const current = entries ? pickCurrentBook(entries) : undefined;
  const others = (entries ?? [])
    .filter((entry) => entry.book.id !== current?.book.id)
    .sort((a, b) => (b.book.lastOpenedAt ?? b.book.addedAt) - (a.book.lastOpenedAt ?? a.book.addedAt))
    .slice(0, RECENT_LIMIT);

  return (
    <Page>
      <header className="flex items-center gap-3 pt-6 pb-6 md:pt-10 md:pb-8">
        <Logo className="size-11 md:hidden" />
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight md:text-4xl">Fovea</h1>
          <p className="text-[15px] text-muted">Read faster, one word at a time.</p>
        </div>
      </header>

      {entries === undefined ? (
        <Spinner className="mx-auto mt-16 size-6 text-muted" label="Loading your library" />
      ) : entries.length === 0 ? (
        <EmptyLibrary />
      ) : (
        <div className="space-y-8">
          {current && <ContinueCard entry={current} />}
          {today && (today.activeMs > 0 || today.words > 0) && (
            <p className="text-[15px] text-muted">
              Today you&apos;ve read <span className="font-semibold text-ink">{formatDuration(today.activeMs)}</span> and{" "}
              <span className="font-semibold text-ink">{formatNumber(today.words)} words</span>.
            </p>
          )}
          <SpeedTestCard />
          {others.length > 0 && (
            <section>
              <SectionTitle
                action={
                  <Link href="/library/" className="text-sm font-medium text-accent hover:underline">
                    See all
                  </Link>
                }
              >
                Your books
              </SectionTitle>
              <ul className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 md:mx-0 md:px-0">
                {others.map(({ book }) => (
                  <li key={book.id} className="w-28 shrink-0 md:w-32">
                    <Link href={`/book/?id=${encodeURIComponent(book.id)}`} className="block rounded-xl">
                      <BookCover book={book} />
                      <p className="mt-2 line-clamp-2 text-sm leading-snug font-medium">{book.title}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Page>
  );
}

function ContinueCard({ entry }: { entry: LibraryEntry }) {
  const { book, progress } = entry;
  const isStarted = readingState(entry) === "reading";
  const percent = Math.round(progress?.percent ?? 0);
  const left = formatDuration(timeLeftMs(entry) ?? 0);

  return (
    <Card className="flex animate-rise gap-4 md:gap-6 md:p-6">
      <Link href={`/book/?id=${encodeURIComponent(book.id)}`} className="w-24 shrink-0 rounded-xl md:w-32" aria-label={`${book.title} details`}>
        <BookCover book={book} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-xs font-semibold tracking-wider text-accent uppercase">{isStarted ? "Continue reading" : "Up next"}</p>
        <h2 className="mt-1 line-clamp-2 text-lg leading-snug font-semibold md:text-xl">{book.title}</h2>
        <p className="truncate text-sm text-muted">{joinAuthors(book.authors)}</p>
        <div className="mt-auto pt-3">
          {isStarted && <ProgressBar value={progress?.percent ?? 0} label={`${percent}% read`} />}
          <p className="mt-1.5 text-xs text-muted">
            {isStarted ? `${percent}% · ${left} left` : `${left} to read`} at {progress?.wpm ?? 0} WPM
          </p>
          <ButtonLink href={readerHref(book.id)} className="mt-3 w-full sm:w-auto">
            <Zap aria-hidden className="size-4" />
            {isStarted ? "Continue" : "Start reading"}
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}

function SpeedTestCard() {
  const settings = useSettings();
  const recommended = settings.recommendedWpm;
  return (
    <Card className="flex items-center gap-4">
      <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Gauge aria-hidden className="size-6" />
      </div>
      <div className="min-w-0 flex-1">
        {recommended ? (
          <>
            <p className="font-semibold">Your recommended speed: {recommended} WPM</p>
            <p className="text-sm text-muted">Practice helps. Retake the test any time to see if it has changed.</p>
          </>
        ) : (
          <>
            <p className="font-semibold">Find your ideal reading speed</p>
            <p className="text-sm text-muted">Read a few short passages at rising speeds and answer questions about each.</p>
          </>
        )}
      </div>
      <ButtonLink href="/speed-test/" variant={recommended ? "secondary" : "primary"} size="sm" className="shrink-0">
        {recommended ? "Retake" : "Take the test"}
      </ButtonLink>
    </Card>
  );
}
