"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Gauge } from "lucide-react";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Controls";
import { Spinner } from "@/components/ui/Feedback";
import { Card, Page, PageHeader, SectionTitle } from "@/components/ui/Page";
import { db } from "@/lib/db/schema";
import { listSpeedTests } from "@/lib/db/speed-tests";
import { formatDate, formatDuration, formatNumber, plural } from "@/lib/format";
import { useSettings, type Settings } from "@/lib/settings";
import type { SpeedTestResult } from "@/lib/types";
import { BarChart, ChartTable, type ChartDatum } from "./BarChart";
import { LineChart } from "./LineChart";
import { dailySeries, summarize, wordsPerMinute, type DayStats } from "./stats";

type Range = "7" | "30" | "90";

const RANGE_OPTIONS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
] as const;

const COMPACT_FROM = 10_000;
const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const weekdayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const shortDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const longDateFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });

const BASELINE_LABELS: Record<Settings["baselineSource"], string> = {
  measured: "your measured normal speed",
  manual: "your normal speed",
  assumed: "the average adult speed",
};

function axisLabel(date: number, range: Range): string {
  return range === "7" ? weekdayFormat.format(date) : shortDateFormat.format(date);
}

function minutesData(days: readonly DayStats[], range: Range): ChartDatum[] {
  return days.map((day) => ({
    key: day.day,
    label: axisLabel(day.date, range),
    longLabel: longDateFormat.format(day.date),
    value: day.activeMs / 60_000,
    valueText: formatDuration(day.activeMs),
    detail: day.wordsRead > 0 ? `${formatNumber(day.wordsRead)} words` : undefined,
  }));
}

function paceData(days: readonly DayStats[], range: Range): ChartDatum[] {
  return days.map((day) => {
    const wpm = wordsPerMinute(day.rsvpWords, day.rsvpMs);
    return {
      key: day.day,
      label: axisLabel(day.date, range),
      longLabel: longDateFormat.format(day.date),
      value: wpm,
      valueText: wpm === null ? "" : `${wpm} WPM`,
      detail: wpm === null ? undefined : `${formatDuration(day.rsvpMs)} speed reading`,
    };
  });
}

export function StatsScreen() {
  const settings = useSettings();
  const [range, setRange] = useState<Range>("30");
  const data = useLiveQuery(async () => {
    const [sessions, progress, tests] = await Promise.all([db.sessions.toArray(), db.progress.toArray(), listSpeedTests()]);
    return { sessions, progress, tests, now: Date.now() };
  }, []);

  if (!data) return <Spinner className="mx-auto mt-24 size-6 text-muted" label="Loading statistics" />;

  const summary = summarize(data.sessions, data.progress, data.tests, settings.baselineWpm);
  const days = dailySeries(data.sessions, Number(range), data.now);
  const minutes = minutesData(days, range);
  const pace = paceData(days, range);
  const totalMs = days.reduce((sum, day) => sum + day.activeMs, 0);
  const totalWords = days.reduce((sum, day) => sum + day.wordsRead, 0);
  const activeDays = days.filter((day) => day.activeMs > 0).length;
  const speedParts = [summary.rsvpWpm && `speed reading ${summary.rsvpWpm}`, summary.textWpm && `normal ${summary.textWpm}`].filter(Boolean);

  return (
    <Page>
      <PageHeader title="Statistics" subtitle="Everything here comes from your own reading on this device." />

      <section aria-label="All-time totals" className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label="Books completed" value={formatNumber(summary.booksCompleted)} />
        <Tile
          label="Words read"
          value={summary.wordsRead >= COMPACT_FROM ? compactNumber.format(summary.wordsRead) : formatNumber(summary.wordsRead)}
          note={summary.wordsRead >= COMPACT_FROM ? formatNumber(summary.wordsRead) : undefined}
        />
        <Tile label="Time reading" value={formatDuration(summary.activeMs)} />
        <Tile
          label="Average speed"
          value={summary.averageWpm ? `${summary.averageWpm} WPM` : "—"}
          note={speedParts.length > 0 ? speedParts.join(" · ") : "Shows after a minute of reading"}
        />
        <Tile
          label="Highest tested speed"
          value={summary.highestTestedWpm ? `${summary.highestTestedWpm} WPM` : "—"}
          note={summary.highestTestedWpm ? "Best result in your speed tests" : "Take the speed test to find it"}
        />
        <Tile label="Time saved" value={formatDuration(summary.timeSavedMs)} note={`By speed reading, vs ${BASELINE_LABELS[settings.baselineSource]} of ${settings.baselineWpm} WPM`} />
      </section>

      <SpeedTestHistory tests={data.tests} />

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Activity</h2>
        <Segmented label="Time range" value={range} options={RANGE_OPTIONS} onChange={setRange} />
      </div>
      <p className="mt-2 text-[15px] text-muted">
        Last {range} days: {formatDuration(totalMs)} reading · {plural(totalWords, "word")} · {plural(activeDays, "day")} with reading
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle>Minutes read per day</SectionTitle>
          {totalMs > 0 ? (
            <BarChart data={minutes} label={`Minutes read per day, last ${range} days`} formatTick={(value) => formatNumber(value)} />
          ) : (
            <EmptyChart>No reading in this period yet.</EmptyChart>
          )}
          <ChartTable caption="Minutes read per day" valueHeading="Reading time" rows={minutes.filter((row) => (row.value ?? 0) > 0)} />
        </Card>
        <Card>
          <SectionTitle>Speed reading pace</SectionTitle>
          <p className="-mt-2 mb-3 text-sm text-muted">Average words per minute on each day you speed-read for at least a minute.</p>
          {pace.some((row) => row.value !== null) ? (
            <LineChart data={pace} label={`Speed reading pace, last ${range} days`} formatTick={(value) => formatNumber(value)} />
          ) : (
            <EmptyChart>Speed-read for a minute or more to see your pace here.</EmptyChart>
          )}
          <ChartTable caption="Speed reading pace per day" valueHeading="Pace" rows={pace.filter((row) => row.value !== null)} />
        </Card>
      </div>
    </Page>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-3xl bg-surface p-4 shadow-card md:p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight md:text-[28px]">{value}</p>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

function EmptyChart({ children }: { children: string }) {
  return <p className="flex h-[220px] items-center justify-center rounded-2xl bg-surface-2 px-6 text-center text-[15px] text-muted">{children}</p>;
}

function SpeedTestHistory({ tests }: { tests: readonly SpeedTestResult[] }) {
  const sorted = [...tests].sort((a, b) => b.takenAt - a.takenAt);
  return (
    <Card className="mt-4">
      <SectionTitle
        action={
          <ButtonLink href="/speed-test/" size="sm" variant={sorted.length > 0 ? "secondary" : "primary"}>
            <Gauge aria-hidden className="size-4" />
            {sorted.length > 0 ? "Retake" : "Take the test"}
          </ButtonLink>
        }
      >
        Speed tests
      </SectionTitle>
      {sorted.length === 0 ? (
        <p className="text-[15px] text-muted">
          Read short passages at rising speeds and answer questions about each to find the fastest speed you can read while still
          understanding about 80%.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {sorted.slice(0, 6).map((test) => (
            <li key={test.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5 text-[15px]">
              <span className="text-muted">{formatDate(test.takenAt)}</span>
              <span>
                <span className="font-semibold">{test.recommendedWpm ? `${test.recommendedWpm} WPM` : "No speed passed"}</span>
                <span className="text-muted">
                  {" "}
                  · {Math.round(test.accuracy * 100)}% correct
                  {test.recommendedWpm > 0 && ` · comfortable ${test.comfortableMin}–${test.comfortableMax}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
