"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Feedback";
import { Card, Page, PageHeader } from "@/components/ui/Page";
import { listSpeedTests, saveSpeedTest } from "@/lib/db/speed-tests";
import { toAppError } from "@/lib/errors";
import { updateSettings } from "@/lib/settings";
import type { SpeedTestResult, SpeedTestRound } from "@/lib/types";
import { BaselineStep } from "./BaselineStep";
import { IntroStep } from "./IntroStep";
import { PASSAGES, type Passage } from "./passages";
import { QuestionsStep } from "./QuestionsStep";
import { ResultsStep } from "./ResultsStep";
import { RsvpRound } from "./RsvpRound";
import { computeResult, createTest, isPassing, nextWpm, recordRound, type TestState } from "./staircase";

interface PendingRound {
  kind: SpeedTestRound["kind"];
  wpm: number;
  durationMs?: number;
}

type Phase =
  | { name: "intro" }
  | { name: "baseline"; passage: Passage }
  | { name: "rsvp"; passage: Passage; wpm: number; roundNumber: number }
  | { name: "questions"; passage: Passage; pending: PendingRound }
  | { name: "feedback"; round: SpeedTestRound; next: number | null }
  | { name: "finishing" }
  | { name: "results"; result: SpeedTestResult; saveError?: string };

interface Flow {
  phase: Phase;
  passages: readonly Passage[];
  /** Index of the next unused passage: none is shown twice in one test. */
  cursor: number;
  test: TestState;
}

const INTRO_FLOW: Flow = { phase: { name: "intro" }, passages: [], cursor: 0, test: createTest() };

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const rsvpCount = (test: TestState): number => test.rounds.filter((round) => round.kind === "rsvp").length;

/** Next RSVP round, or null when the staircase is done or the passages ran out. */
function planRsvp(flow: Flow, test: TestState): Flow | null {
  const wpm = nextWpm(test);
  if (wpm === null || flow.cursor >= flow.passages.length) return null;
  const passage = flow.passages[flow.cursor];
  return { ...flow, test, cursor: flow.cursor + 1, phase: { name: "rsvp", passage, wpm, roundNumber: rsvpCount(test) + 1 } };
}

export function SpeedTest() {
  const [flow, setFlow] = useState<Flow>(INTRO_FLOW);
  const [includeBaseline, setIncludeBaseline] = useState(true);
  const [pastResults, setPastResults] = useState<SpeedTestResult[]>([]);
  const [isQuitOpen, setIsQuitOpen] = useState(false);
  const isIntro = flow.phase.name === "intro";

  useEffect(() => {
    if (!isIntro) return;
    let cancelled = false;
    listSpeedTests()
      .then((results) => {
        if (!cancelled) setPastResults(results);
      })
      .catch(() => {
        if (!cancelled) setPastResults([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isIntro]);

  const start = () => {
    const passages = shuffled(PASSAGES);
    const base: Flow = { phase: { name: "intro" }, passages, cursor: 0, test: createTest() };
    if (includeBaseline) {
      setFlow({ ...base, cursor: 1, phase: { name: "baseline", passage: passages[0] } });
      return;
    }
    const first = planRsvp(base, base.test);
    if (first) setFlow(first);
  };

  const finish = async (test: TestState) => {
    setFlow((current) => ({ ...current, phase: { name: "finishing" } }));
    const outcome = computeResult(test.rounds);
    const hasPass = test.rounds.some((round) => round.kind === "rsvp" && round.passed);
    const draft = { takenAt: Date.now(), ...outcome, rounds: [...test.rounds] };
    let result: SpeedTestResult = { ...draft, id: "unsaved" };
    let saveError: string | undefined;
    try {
      result = await saveSpeedTest(draft);
    } catch (error) {
      saveError = toAppError(error).message;
    }
    // Without a single pass there is no real recommendation, so the saved preference is left alone.
    if (hasPass) updateSettings({ recommendedWpm: outcome.recommendedWpm });
    if (outcome.baselineWpm !== undefined) updateSettings({ baselineWpm: outcome.baselineWpm, baselineSource: "measured" });
    setFlow((current) => ({ ...current, phase: { name: "results", result, saveError } }));
  };

  const submitAnswers = (passage: Passage, pending: PendingRound, correct: number, total: number) => {
    const round: SpeedTestRound = {
      passageId: passage.id,
      kind: pending.kind,
      wpm: pending.wpm,
      correct,
      total,
      passed: isPassing(correct, total),
      ...(pending.durationMs !== undefined ? { durationMs: pending.durationMs } : {}),
    };
    const test = recordRound(flow.test, round);
    const next = flow.cursor >= flow.passages.length ? null : nextWpm(test);
    setFlow({ ...flow, test, phase: { name: "feedback", round, next } });
  };

  const continueTest = () => {
    if (flow.phase.name !== "feedback") return;
    const planned = flow.phase.next === null ? null : planRsvp(flow, flow.test);
    if (planned) setFlow(planned);
    else void finish(flow.test);
  };

  const quit = () => {
    setIsQuitOpen(false);
    setFlow(INTRO_FLOW);
  };

  const { phase } = flow;
  const canQuit = phase.name !== "intro" && phase.name !== "results" && phase.name !== "finishing";

  return (
    <Page>
      {phase.name !== "rsvp" && (
        <PageHeader
          title="Reading speed test"
          backHref="/stats/"
          backLabel="Statistics"
          actions={
            canQuit ? (
              <Button variant="ghost" size="sm" onClick={() => setIsQuitOpen(true)}>
                Quit test
              </Button>
            ) : undefined
          }
        />
      )}
      {phase.name === "intro" && (
        <IntroStep pastResults={pastResults} includeBaseline={includeBaseline} onIncludeBaselineChange={setIncludeBaseline} onStart={start} />
      )}
      {phase.name === "baseline" && (
        <BaselineStep
          key={phase.passage.id}
          passage={phase.passage}
          onDone={(durationMs, wpm) =>
            setFlow({ ...flow, phase: { name: "questions", passage: phase.passage, pending: { kind: "baseline", wpm, durationMs } } })
          }
        />
      )}
      {phase.name === "rsvp" && (
        <RsvpRound
          key={phase.passage.id}
          passage={phase.passage}
          wpm={phase.wpm}
          roundNumber={phase.roundNumber}
          onDone={() => setFlow({ ...flow, phase: { name: "questions", passage: phase.passage, pending: { kind: "rsvp", wpm: phase.wpm } } })}
          onQuit={() => setIsQuitOpen(true)}
        />
      )}
      {phase.name === "questions" && (
        <QuestionsStep
          key={phase.passage.id}
          passage={phase.passage}
          onSubmit={(correct, total) => submitAnswers(phase.passage, phase.pending, correct, total)}
        />
      )}
      {phase.name === "feedback" && (
        <Card>
          <p role="status" className="text-2xl font-semibold tracking-tight">
            {phase.round.correct} of {phase.round.total} correct · {phase.round.passed ? "passed" : "not passed"}
          </p>
          <p className="mt-2 text-[15px] text-muted">
            {phase.next === null ? "That's enough rounds. Next we work out your result." : `Next up: ${phase.next} words per minute.`}
          </p>
          <Button size="lg" className="mt-4" onClick={continueTest}>
            {phase.next === null ? "See my result" : "Continue"}
          </Button>
        </Card>
      )}
      {phase.name === "finishing" && (
        <Card className="flex items-center gap-3">
          <Spinner label="Working out your result" />
          <p className="text-[15px]">Working out your result</p>
        </Card>
      )}
      {phase.name === "results" && <ResultsStep result={phase.result} saveError={phase.saveError} onRetake={() => setFlow(INTRO_FLOW)} />}

      <ConfirmDialog
        open={isQuitOpen}
        title="Quit the test?"
        message="Nothing from this test will be saved."
        confirmLabel="Quit test"
        isDestructive
        onConfirm={quit}
        onCancel={() => setIsQuitOpen(false)}
      />
    </Page>
  );
}
