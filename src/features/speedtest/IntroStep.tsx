"use client";

import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Controls";
import { Card, SectionTitle } from "@/components/ui/Page";
import { formatDate, formatNumber } from "@/lib/format";
import type { SpeedTestResult } from "@/lib/types";

const PAST_RESULTS_SHOWN = 3;

interface IntroStepProps {
  pastResults: readonly SpeedTestResult[];
  includeBaseline: boolean;
  onIncludeBaselineChange: (value: boolean) => void;
  onStart: () => void;
}

export function IntroStep({ pastResults, includeBaseline, onIncludeBaselineChange, onStart }: IntroStepProps) {
  const recent = [...pastResults].sort((a, b) => b.takenAt - a.takenAt).slice(0, PAST_RESULTS_SHOWN);
  return (
    <div className="space-y-5">
      <Card>
        <h2 className="text-lg font-semibold tracking-tight">Find your best reading speed</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          You will read about 4 to 8 short passages, one word at a time, starting at 200 words per minute. After each one you answer 5
          multiple-choice questions, with no going back to the text. Understand 4 out of 5 and the next passage goes faster; miss more and
          it slows down. Each round takes about a minute.
        </p>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          Your result is the fastest speed where you still understood about 80% of what you read. Use your usual reader settings and sit
          somewhere quiet.
        </p>
        <div className="mt-3 border-t border-line pt-1">
          <Switch
            label="Also measure my normal reading speed first"
            description="You read one passage as normal text. This powers the time-saved statistic. Adds about one minute."
            checked={includeBaseline}
            onChange={onIncludeBaselineChange}
          />
        </div>
        <Button size="lg" className="mt-3 w-full sm:w-auto" onClick={onStart}>
          Start the test
        </Button>
      </Card>

      {recent.length > 0 && (
        <section aria-label="Previous results">
          <SectionTitle>Previous results</SectionTitle>
          <ul className="space-y-2">
            {recent.map((result) => (
              <li key={result.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card">
                <span className="text-sm text-muted">{formatDate(result.takenAt)}</span>
                <span className="text-[15px] font-semibold">{result.recommendedWpm ? `${formatNumber(result.recommendedWpm)} WPM` : "No speed passed"}</span>
                <span className="text-sm text-muted">{Math.round(result.accuracy * 100)}% correct</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
