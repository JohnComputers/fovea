"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Page";
import { RsvpEngine } from "@/features/reader/engine/engine";
import { tokenizeChapters } from "@/features/reader/engine/tokenize";
import { RsvpWord, type RsvpWordHandle } from "@/features/reader/RsvpWord";
import { useWakeLock } from "@/lib/hooks";
import { useSettings } from "@/lib/settings";
import type { Passage } from "./passages";

const COUNTDOWN_FROM = 3;

interface RsvpRoundProps {
  passage: Passage;
  wpm: number;
  roundNumber: number;
  onDone: () => void;
  onQuit: () => void;
}

type Stage = "ready" | "countdown" | "playing";

export function RsvpRound({ passage, wpm, roundNumber, onDone, onQuit }: RsvpRoundProps) {
  const settings = useSettings();
  const { pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords } = settings;
  const [stage, setStage] = useState<Stage>("ready");
  const [count, setCount] = useState(COUNTDOWN_FROM);
  const [isPaused, setIsPaused] = useState(false);
  const wordRef = useRef<RsvpWordHandle>(null);
  const engineRef = useRef<RsvpEngine | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const book = useMemo(() => tokenizeChapters([{ title: passage.title, paragraphs: passage.text.split("\n\n") }]), [passage]);
  // Memoised on the four booleans so a settings change elsewhere cannot rebuild the engine mid-round.
  const timing = useMemo(
    () => ({ pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords }),
    [pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords],
  );

  useWakeLock(stage === "playing" && !isPaused);

  useEffect(() => {
    if (stage !== "countdown") return;
    const id = window.setTimeout(() => {
      if (count <= 1) setStage("playing");
      else setCount(count - 1);
    }, 1000);
    return () => window.clearTimeout(id);
  }, [stage, count]);

  useEffect(() => {
    if (stage !== "playing") return;
    const engine = new RsvpEngine({
      words: book.words,
      flags: book.flags,
      wpm,
      timing,
      onWord: (index) => wordRef.current?.show(book.words[index] ?? ""),
      onStatus: (status) => {
        if (status === "finished") onDoneRef.current();
      },
    });
    engineRef.current = engine;
    engine.play();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [stage, book, wpm, timing]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || stage !== "playing") return;
    if (isPaused) engine.pause();
    else engine.play();
  }, [isPaused, stage]);

  // Minimising the app or locking the screen hides the page: stop so no words are missed.
  useEffect(() => {
    if (stage === "ready") return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") setIsPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [stage]);

  if (stage === "ready") {
    return (
      <Card>
        <p className="text-sm font-medium text-muted">
          Round {roundNumber} · {wpm} WPM
        </p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight">Ready when you are</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          Words will appear one at a time in the centre of the screen. Keep your eyes on the coloured letter and read for meaning.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="lg" onClick={() => setStage("countdown")}>
            Start
          </Button>
          <Button size="lg" variant="ghost" onClick={onQuit}>
            Quit test
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div role="region" aria-label={`Round ${roundNumber}, ${wpm} words per minute`} className="fixed inset-0 z-40 flex flex-col bg-bg">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        {stage === "countdown" ? (
          <p aria-live="assertive" className="text-7xl font-semibold text-muted tabular-nums">
            {count}
          </p>
        ) : (
          <RsvpWord ref={wordRef} fontSize={settings.rsvpFontSize} font={settings.rsvpFont} highlightOrp={settings.orpHighlight} />
        )}
      </div>
      {stage === "playing" && (
        <div className="flex items-center justify-center gap-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {isPaused ? (
            <>
              <p className="sr-only" role="status">
                Paused
              </p>
              <Button size="lg" onClick={() => setIsPaused(false)}>
                <Play aria-hidden className="size-5" />
                Paused · Resume
              </Button>
              <Button size="lg" variant="ghost" onClick={onQuit}>
                Quit test
              </Button>
            </>
          ) : (
            <IconButton label="Pause" variant="secondary" onClick={() => setIsPaused(true)}>
              <Pause aria-hidden className="size-5" />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}
