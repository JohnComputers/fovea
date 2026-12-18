"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { BookmarkPlus, X, Zap } from "lucide-react";
import {
  Fragment,
  memo,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type Ref,
} from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { WPM_MAX, clamp, type Settings } from "@/lib/settings";
import { chapterAt, paragraphAt, type TokenizedBook } from "./engine/tokenize";
import type { ReaderViewHandle } from "./RsvpView";
import { percentOf, type ReadingTracker } from "./useReadingTracker";

const TOP_PADDING_PX = 88;
const BOTTOM_PADDING_PX = 176;
const CONTENT_MAX_WIDTH_PX = 680;
const LINE_HEIGHT = 1.7;
const ACTIVITY_TICK_MS = 2000;
/** No scrolling or tapping for this long counts as a break, not reading. */
const IDLE_AFTER_MS = 60_000;
const REPORT_EVERY_MS = 10_000;
const UI_UPDATE_MS = 250;

type Item = { kind: "heading"; chapter: number } | { kind: "paragraph"; paragraph: number };

function buildItems(book: TokenizedBook): { items: Item[]; paragraphItem: Int32Array } {
  const items: Item[] = [];
  const paragraphItem = new Int32Array(book.paragraphStarts.length);
  let lastChapter = -1;
  book.paragraphChapters.forEach((chapter, paragraph) => {
    if (chapter !== lastChapter) {
      items.push({ kind: "heading", chapter });
      lastChapter = chapter;
    }
    paragraphItem[paragraph] = items.length;
    items.push({ kind: "paragraph", paragraph });
  });
  return { items, paragraphItem };
}

function paragraphRange(book: TokenizedBook, paragraph: number): [number, number] {
  return [book.paragraphStarts[paragraph], book.paragraphStarts[paragraph + 1] ?? book.words.length];
}

function estimateSize(item: Item, book: TokenizedBook, fontSize: number): number {
  if (item.kind === "heading") return fontSize * 4.5;
  const [start, end] = paragraphRange(book, item.paragraph);
  let characters = 0;
  for (let i = start; i < end; i++) characters += book.words[i].length + 1;
  const width = Math.min(CONTENT_MAX_WIDTH_PX, typeof window === "undefined" ? 400 : window.innerWidth) - 40;
  const charactersPerLine = Math.max(20, width / (fontSize * 0.5));
  return Math.ceil(characters / charactersPerLine) * fontSize * LINE_HEIGHT + fontSize;
}

type ParagraphProps = {
  words: readonly string[];
  start: number;
  end: number;
  /** -1 when the selected word is not in this paragraph, so other paragraphs skip re-rendering. */
  selected: number;
  marked: number;
};

const Paragraph = memo(function Paragraph({ words, start, end, selected, marked }: ParagraphProps) {
  const parts = [];
  for (let i = start; i < end; i++) {
    const className = i === selected ? "rounded bg-accent text-bg" : i === marked ? "rounded bg-accent-soft" : undefined;
    parts.push(
      <Fragment key={i}>
        <span data-w={i} className={className}>
          {words[i]}
        </span>{" "}
      </Fragment>,
    );
  }
  return <p className="pb-[1em]">{parts}</p>;
});

type TextViewProps = {
  ref?: Ref<ReaderViewHandle>;
  book: TokenizedBook;
  tracker: ReadingTracker;
  settings: Settings;
  startIndex: number;
  onPositionChange: (wordIndex: number) => void;
  onStartRsvp: (wordIndex: number) => void;
  onBookmark: (wordIndex: number) => void;
  onReachEnd: () => void;
};

/** Normal reading: the whole book as scrollable text. Tap a word to speed-read or bookmark from it. */
export function TextView({ ref, book, tracker, settings, startIndex, onPositionChange, onStartRsvp, onBookmark, onReachEnd }: TextViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isUserScrollRef = useRef(false);
  const lastIndexRef = useRef(startIndex);
  const forwardWordsRef = useRef(0);
  const activeMsRef = useRef(0);
  const lastInteractionRef = useRef(0);
  const lastUiUpdateRef = useRef(0);
  const frameRef = useRef(0);
  const hasReachedEndRef = useRef(false);
  const [selected, setSelected] = useState(-1);
  const [marked, setMarked] = useState(startIndex);
  const [uiIndex, setUiIndex] = useState(startIndex);
  const { items, paragraphItem } = useMemo(() => buildItems(book), [book]);
  const fontSize = settings.textFontSize;

  // eslint-disable-next-line react-hooks/incompatible-library -- the virtualizer object is read only during render and in handlers
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => estimateSize(items[index], book, fontSize),
    overscan: 4,
    paddingStart: TOP_PADDING_PX,
    paddingEnd: BOTTOM_PADDING_PX,
    scrollPaddingStart: TOP_PADDING_PX - 8,
  });

  const scrollToWord = (wordIndex: number) => {
    isUserScrollRef.current = false;
    lastIndexRef.current = wordIndex;
    virtualizer.scrollToIndex(paragraphItem[paragraphAt(book, wordIndex)] ?? 0, { align: "start" });
  };

  const scrollToStart = useEffectEvent(() => {
    scrollToWord(startIndex);
    scrollRef.current?.focus({ preventScroll: true });
  });

  useEffect(() => {
    scrollToStart();
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      seek: (wordIndex: number) => {
        const target = clamp(wordIndex, 0, Math.max(0, book.words.length - 1));
        tracker.setPosition(target);
        onPositionChange(target);
        setUiIndex(target);
        setMarked(target);
        setSelected(-1);
        scrollToWord(target);
      },
      pause: () => undefined,
    }),
  );

  const reportReading = useEffectEvent(() => {
    const activeMs = activeMsRef.current;
    activeMsRef.current = 0;
    // Jumping far ahead is not reading: count at most what a very fast reader could cover.
    const words = Math.min(forwardWordsRef.current, Math.floor((activeMs / 60_000) * WPM_MAX));
    forwardWordsRef.current = 0;
    tracker.addReading("text", activeMs, words);
  });

  useEffect(() => {
    let last = performance.now();
    let sinceReport = 0;
    lastInteractionRef.current = last;
    const tick = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(now - last, ACTIVITY_TICK_MS * 2);
      last = now;
      if (document.visibilityState === "visible" && now - lastInteractionRef.current < IDLE_AFTER_MS) activeMsRef.current += elapsed;
      sinceReport += elapsed;
      if (sinceReport >= REPORT_EVERY_MS) {
        sinceReport = 0;
        reportReading();
      }
    }, ACTIVITY_TICK_MS);
    const save = () => {
      reportReading();
      tracker.flush();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [tracker]);

  const topWordIndex = (offset: number): number | null => {
    for (const virtualItem of virtualizer.getVirtualItems()) {
      if (virtualItem.end <= offset) continue;
      const item = items[virtualItem.index];
      if (item.kind === "heading") return book.chapterStarts[item.chapter];
      const [start, end] = paragraphRange(book, item.paragraph);
      const fraction = clamp((offset - virtualItem.start) / Math.max(1, virtualItem.size), 0, 1);
      return Math.min(end - 1, start + Math.floor(fraction * (end - start)));
    }
    return null;
  };

  const updatePosition = () => {
    const element = scrollRef.current;
    if (!element || !isUserScrollRef.current) return;
    const now = performance.now();
    lastInteractionRef.current = now;
    const isAtEnd = element.scrollTop + element.clientHeight >= element.scrollHeight - 8;
    const index = isAtEnd ? book.words.length - 1 : topWordIndex(element.scrollTop + TOP_PADDING_PX);
    if (index === null) return;
    forwardWordsRef.current += Math.max(0, index - lastIndexRef.current);
    lastIndexRef.current = index;
    tracker.setPosition(index);
    if (isAtEnd || now - lastUiUpdateRef.current > UI_UPDATE_MS) {
      lastUiUpdateRef.current = now;
      setUiIndex(index);
      onPositionChange(index);
    }
    if (isAtEnd && !hasReachedEndRef.current) {
      hasReachedEndRef.current = true;
      onReachEnd();
    }
  };

  const handleScroll = () => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      updatePosition();
    });
  };

  const markUserScroll = () => {
    isUserScrollRef.current = true;
    lastInteractionRef.current = performance.now();
  };

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-w]");
    if (!target) {
      setSelected(-1);
      return;
    }
    const index = Number(target.dataset.w);
    setSelected((current) => (current === index ? -1 : index));
  };

  const chapterIndex = chapterAt(book, uiIndex);
  const chapterTitle = book.chapterTitles[chapterIndex] || `Chapter ${chapterIndex + 1}`;

  return (
    <>
      <div
        ref={scrollRef}
        role="region"
        aria-label="Book text"
        tabIndex={0}
        className={`h-dvh overflow-y-auto overscroll-contain outline-none ${settings.textFont === "serif" ? "font-serif" : "font-reader"}`}
        style={{ fontSize, lineHeight: LINE_HEIGHT }}
        onScroll={handleScroll}
        onWheel={markUserScroll}
        onTouchStart={markUserScroll}
        onPointerDown={markUserScroll}
        onKeyDown={markUserScroll}
        onClick={handleClick}
      >
        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const item = items[virtualItem.index];
            return (
              <div
                key={virtualItem.key}
                data-index={virtualItem.index}
                ref={virtualizer.measureElement}
                className="absolute top-0 left-0 w-full"
                style={{ transform: `translateY(${virtualItem.start}px)` }}
              >
                <div className="mx-auto px-5" style={{ maxWidth: CONTENT_MAX_WIDTH_PX }}>
                  {item.kind === "heading" ? (
                    <h2 className="pt-[2em] pb-[0.8em] font-sans text-[1.3em] leading-snug font-semibold tracking-tight">
                      {book.chapterTitles[item.chapter] || `Chapter ${item.chapter + 1}`}
                    </h2>
                  ) : (
                    <ParagraphItem book={book} paragraph={item.paragraph} selected={selected} marked={marked} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {selected >= 0 ? (
        <div role="toolbar" aria-label="Selected word" className="fixed inset-x-0 bottom-0 z-20 animate-rise px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-md items-center gap-1 rounded-full bg-surface p-1.5 shadow-card">
            <Button className="min-w-0 flex-1" onClick={() => onStartRsvp(selected)}>
              <Zap aria-hidden className="size-4" />
              Speed-read from here
            </Button>
            <IconButton label="Bookmark this word" onClick={() => onBookmark(selected)}>
              <BookmarkPlus aria-hidden className="size-5" />
            </IconButton>
            <IconButton label="Clear selection" onClick={() => setSelected(-1)}>
              <X aria-hidden className="size-5" />
            </IconButton>
          </div>
        </div>
      ) : (
        <p className="pointer-events-none fixed inset-x-0 bottom-0 z-10 truncate bg-gradient-to-t from-bg via-bg/90 to-transparent px-6 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-xs text-muted">
          {chapterTitle} · {Math.round(percentOf(uiIndex, book.words.length))}%
        </p>
      )}
    </>
  );
}

function ParagraphItem({ book, paragraph, selected, marked }: { book: TokenizedBook; paragraph: number; selected: number; marked: number }) {
  const [start, end] = paragraphRange(book, paragraph);
  const inside = (index: number) => (index >= start && index < end ? index : -1);
  return <Paragraph words={book.words} start={start} end={end} selected={inside(selected)} marked={inside(marked)} />;
}
