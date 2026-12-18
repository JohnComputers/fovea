"use client";

import { CircleCheck, List, ListRestart, Minus, Pause, Play, Plus, RotateCcw, RotateCw } from "lucide-react";
import { useEffect, useEffectEvent, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { formatDuration, formatNumber } from "@/lib/format";
import { useWakeLock } from "@/lib/hooks";
import { WPM_MAX, WPM_MIN, clamp, getSettings, type Settings } from "@/lib/settings";
import { RsvpEngine, type EngineStatus } from "./engine/engine";
import { remainingMs, type TimingOptions, type TimingTable } from "./engine/timing";
import { chapterAt, chapterRange, type TokenizedBook } from "./engine/tokenize";
import { RsvpWord, type RsvpWordHandle } from "./RsvpWord";
import { percentOf, type ReadingTracker } from "./useReadingTracker";

/** A modal <dialog> moves focus into itself, keeps it there and blocks the reader behind; Escape closes it. */
const showModalOnMount = (dialog: HTMLDialogElement | null) => {
  if (dialog && !dialog.open) dialog.showModal();
};

/** What the reader screen can ask either reading view to do. */
export interface ReaderViewHandle {
  seek(wordIndex: number): void;
  pause(): void;
}

const UI_UPDATE_MS = 250;
const STATS_FLUSH_MS = 10_000;
const SKIP_MS = 10_000;
const WPM_STEP = 25;

type RsvpViewProps = {
  ref?: Ref<ReaderViewHandle>;
  bookId: string;
  bookTitle: string;
  book: TokenizedBook;
  tracker: ReadingTracker;
  settings: Settings;
  timing: TimingOptions;
  table: TimingTable;
  wpm: number;
  onWpmChange: (wpm: number) => void;
  onPositionChange: (wordIndex: number) => void;
  onPlayingChange: (isPlaying: boolean) => void;
  onOpenContents: () => void;
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function timingOf(settings: Settings): TimingOptions {
  const { pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords } = settings;
  return { pauseOnPunctuation, pauseOnParagraph, pauseOnChapter, adaptiveLongWords };
}

/** Speed reading: one word at a time, with the controls out of the way while playing. */
export function RsvpView({
  ref,
  bookId,
  bookTitle,
  book,
  tracker,
  settings,
  timing,
  table,
  wpm,
  onWpmChange,
  onPositionChange,
  onPlayingChange,
  onOpenContents,
}: RsvpViewProps) {
  const wordRef = useRef<RsvpWordHandle>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const finishedTitleId = useId();
  const engineRef = useRef<RsvpEngine | null>(null);
  const lastUiUpdateRef = useRef(0);
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [index, setIndex] = useState(() => tracker.current.wordIndex);
  const isPlaying = status === "playing";

  useWakeLock(settings.keepScreenOn && isPlaying);

  const handleWord = useEffectEvent((wordIndex: number) => {
    wordRef.current?.show(book.words[wordIndex] ?? "");
    tracker.setPosition(wordIndex);
    const now = performance.now();
    // Every word goes to the DOM directly; React only redraws the progress a few times a second.
    if (engineRef.current?.currentStatus === "playing" && now - lastUiUpdateRef.current < UI_UPDATE_MS) return;
    lastUiUpdateRef.current = now;
    setIndex(wordIndex);
    onPositionChange(wordIndex);
  });

  const handleStatus = useEffectEvent((next: EngineStatus, wordIndex: number) => {
    setStatus(next);
    onPlayingChange(next === "playing");
    if (next === "playing") return;
    setIndex(wordIndex);
    onPositionChange(wordIndex);
    if (next === "finished") tracker.markCompleted();
    tracker.save();
  });

  useEffect(() => {
    const engine: RsvpEngine = new RsvpEngine({
      words: book.words,
      flags: book.flags,
      wpm: tracker.current.wpm,
      timing: timingOf(getSettings()),
      startIndex: tracker.current.wordIndex,
      onWord: (wordIndex) => handleWord(wordIndex),
      onStatus: (next) => {
        if (next !== "playing") collect();
        handleStatus(next, engine.currentIndex);
      },
    });
    const collect = () => tracker.addReading("rsvp", engine.takePlayedMs(), engine.takeAdvancedWords(), engine.currentWpm);
    engineRef.current = engine;
    wordRef.current?.show(book.words[engine.currentIndex] ?? "");
    const interval = window.setInterval(() => {
      if (engine.currentStatus === "playing") collect();
    }, STATS_FLUSH_MS);
    return () => {
      window.clearInterval(interval);
      engine.destroy();
      collect();
      engineRef.current = null;
      tracker.flush();
    };
  }, [book, tracker]);

  useEffect(() => {
    engineRef.current?.setWpm(wpm);
  }, [wpm]);

  useEffect(() => {
    engineRef.current?.setTiming(timing);
  }, [timing]);

  // Pause when the app is minimised, the tab is switched or the screen locks.
  useEffect(() => {
    const pauseAndSave = () => {
      engineRef.current?.pause();
      tracker.flush();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") pauseAndSave();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", pauseAndSave);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", pauseAndSave);
    };
  }, [tracker]);

  useImperativeHandle(
    ref,
    () => ({
      seek: (wordIndex: number) => engineRef.current?.seek(wordIndex),
      pause: () => engineRef.current?.pause(),
    }),
    [],
  );

  const toggle = () => engineRef.current?.toggle();
  const skip = (deltaMs: number) => engineRef.current?.skipTime(deltaMs);
  const restartChapter = () => {
    const engine = engineRef.current;
    if (engine) engine.seek(chapterRange(book, chapterAt(book, engine.currentIndex))[0]);
  };
  const changeWpm = (value: number) => {
    const next = clamp(value, WPM_MIN, WPM_MAX);
    engineRef.current?.setWpm(next);
    onWpmChange(next);
  };
  const readAgain = () => {
    // Render without the finished dialog first: it held focus, and Play should get it back.
    flushSync(() => {
      tracker.restart();
      engineRef.current?.seek(0);
    });
    playRef.current?.focus();
  };
  // Escape closes the finished dialog: pause on the last word so Play and the other controls work again.
  const leaveFinished = () => {
    const engine = engineRef.current;
    if (engine) engine.seek(engine.currentIndex);
  };

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (isEditableTarget(event.target) || document.querySelector("dialog[open]")) return;
    const isOnButton = event.target instanceof HTMLElement && event.target.closest("button, a") !== null;
    if (event.key === " " && isOnButton) return; // the focused button handles Space itself
    if (event.key === " " || event.key === "k") toggle();
    else if (event.key === "ArrowLeft") skip(-SKIP_MS);
    else if (event.key === "ArrowRight") skip(SKIP_MS);
    else if (event.key === "ArrowUp") changeWpm(wpm + WPM_STEP);
    else if (event.key === "ArrowDown") changeWpm(wpm - WPM_STEP);
    else return;
    event.preventDefault();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const total = book.words.length;
  const chapterIndex = chapterAt(book, index);
  const chapterTitle = book.chapterTitles[chapterIndex] || `Chapter ${chapterIndex + 1}`;
  const percent = percentOf(index, total);
  const timeLeft = formatDuration(remainingMs(table, index, wpm));

  return (
    <div className="flex h-dvh flex-col">
      <div aria-hidden className={`fixed inset-x-0 top-0 h-0.5 transition-opacity ${isPlaying ? "opacity-100" : "opacity-0"}`}>
        <div className="h-full bg-accent/60" style={{ width: `${percent}%` }} />
      </div>

      <div className="relative flex min-h-0 flex-1 cursor-pointer items-center px-3" onClick={toggle}>
        <RsvpWord
          ref={wordRef}
          fontSize={settings.rsvpFontSize}
          font={settings.rsvpFont}
          highlightOrp={settings.orpHighlight}
          initialWord={book.words[index] ?? ""}
        />
        {!isPlaying && status !== "finished" && (
          <p className="pointer-events-none absolute inset-x-0 bottom-6 text-center text-sm text-muted">
            {status === "idle" ? "Tap the word or press Play to start" : "Paused"}
          </p>
        )}
      </div>

      <div className="mx-auto w-full max-w-xl shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className={isPlaying ? "invisible" : "animate-fade-in"} inert={isPlaying}>
          <p className="truncate text-center text-sm font-medium">{chapterTitle}</p>
          <input
            type="range"
            className="range mt-1"
            min={0}
            max={Math.max(0, total - 1)}
            value={index}
            aria-label="Reading position"
            aria-valuetext={`${Math.round(percent)}%, ${chapterTitle}`}
            onChange={(event) => engineRef.current?.seek(Number(event.target.value))}
          />
          <p className="flex flex-wrap justify-center gap-x-3 text-center text-[13px] text-muted tabular-nums">
            <span>{Math.round(percent)}%</span>
            <span>{timeLeft} left</span>
            <span>
              {formatNumber(index)} of {formatNumber(total)} words read
            </span>
          </p>
          <label className="mt-3 block">
            <span className="sr-only">Reading speed in words per minute</span>
            <input
              type="range"
              className="range"
              min={WPM_MIN}
              max={WPM_MAX}
              step={WPM_STEP}
              value={wpm}
              aria-valuetext={`${wpm} words per minute`}
              onChange={(event) => changeWpm(Number(event.target.value))}
            />
          </label>
        </div>

        <div className="flex items-center justify-center gap-3 py-1">
          <IconButton label="Slower" variant="secondary" onClick={() => changeWpm(wpm - WPM_STEP)}>
            <Minus aria-hidden className="size-5" />
          </IconButton>
          <p className="min-w-24 text-center text-base font-semibold tabular-nums" aria-live="polite">
            {wpm} <span className="text-xs font-medium text-muted">WPM</span>
          </p>
          <IconButton label="Faster" variant="secondary" onClick={() => changeWpm(wpm + WPM_STEP)}>
            <Plus aria-hidden className="size-5" />
          </IconButton>
        </div>

        <div
          className={`flex items-center justify-between gap-1 transition-opacity duration-300 ${
            isPlaying ? "opacity-35 focus-within:opacity-100 hover:opacity-100" : ""
          }`}
        >
          <IconButton label="Restart chapter" onClick={restartChapter}>
            <ListRestart aria-hidden className="size-6" />
          </IconButton>
          <IconButton label="Back 10 seconds" onClick={() => skip(-SKIP_MS)}>
            <RotateCcw aria-hidden className="size-6" />
          </IconButton>
          <IconButton ref={playRef} label={isPlaying ? "Pause" : "Play"} size="lg" variant="primary" onClick={toggle} className="size-16">
            {isPlaying ? <Pause aria-hidden className="size-7" fill="currentColor" /> : <Play aria-hidden className="ml-1 size-7" fill="currentColor" />}
          </IconButton>
          <IconButton label="Forward 10 seconds" onClick={() => skip(SKIP_MS)}>
            <RotateCw aria-hidden className="size-6" />
          </IconButton>
          <IconButton label="Chapters" onClick={onOpenContents}>
            <List aria-hidden className="size-6" />
          </IconButton>
        </div>
      </div>

      {status === "finished" && (
        <dialog
          ref={showModalOnMount}
          aria-labelledby={finishedTitleId}
          onClose={leaveFinished}
          className="m-0 h-dvh max-h-none w-full max-w-none animate-fade-in items-center justify-center border-0 bg-bg/95 p-6 text-ink backdrop:bg-transparent open:flex"
        >
          <div className="max-w-sm text-center">
            <CircleCheck aria-hidden className="mx-auto size-12 text-success" />
            <h2 id={finishedTitleId} className="mt-4 text-2xl font-semibold tracking-tight">
              You finished the book
            </h2>
            <p className="mt-2 text-muted">{bookTitle} is now on your Completed shelf.</p>
            <div className="mt-7 flex flex-col gap-2">
              <ButtonLink href={`/book/?id=${encodeURIComponent(bookId)}`} size="lg">
                Back to the book
              </ButtonLink>
              <ButtonLink href="/stats/" variant="secondary" size="lg">
                See your statistics
              </ButtonLink>
              <Button variant="ghost" onClick={readAgain}>
                Read again from the start
              </Button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
