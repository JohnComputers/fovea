"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from "react";
import type { ReaderFont } from "@/lib/settings";
import { splitAtOrp } from "./engine/orp";

export interface RsvpWordHandle {
  /** Shows a word immediately by writing to the DOM: no React render per word. */
  show(word: string): void;
}

type RsvpWordProps = {
  ref?: Ref<RsvpWordHandle>;
  fontSize: number;
  font: ReaderFont;
  highlightOrp: boolean;
  /** Shown on first paint, before any show() call. */
  initialWord?: string;
};

interface WordElements {
  text: HTMLDivElement;
  before: HTMLSpanElement;
  focus: HTMLSpanElement;
  after: HTMLSpanElement;
}

/** Rough glyph width in em for the reading fonts, used to shrink very long words so they fit. */
const CHAR_WIDTH_EM = 0.6;
const SIDE_MARGIN_PX = 12;

function paint(elements: WordElements, word: string, fontSize: number, halfWidth: number): void {
  const [before, focus, after] = splitAtOrp(word);
  elements.before.textContent = before;
  elements.focus.textContent = focus;
  elements.after.textContent = after;
  // The focus letter stays fixed at the centre, so the longer side must fit in half the width.
  const longestSide = Math.max(Array.from(before).length, Array.from(after).length) + 0.5;
  const needed = longestSide * CHAR_WIDTH_EM * fontSize;
  const scale = halfWidth > 0 && needed > halfWidth ? halfWidth / needed : 1;
  elements.text.style.fontSize = `${Math.floor(fontSize * scale)}px`;
}

/**
 * One word, positioned so its optimal recognition point sits on the fixed centre line
 * between the two guide ticks. The eye never has to move.
 */
export function RsvpWord({ ref, fontSize, font, highlightOrp, initialWord = "" }: RsvpWordProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const beforeRef = useRef<HTMLSpanElement>(null);
  const focusRef = useRef<HTMLSpanElement>(null);
  const afterRef = useRef<HTMLSpanElement>(null);
  const state = useRef({ word: initialWord, fontSize, halfWidth: 0 });

  const repaint = useCallback(() => {
    const text = textRef.current;
    const before = beforeRef.current;
    const focus = focusRef.current;
    const after = afterRef.current;
    if (!text || !before || !focus || !after) return;
    paint({ text, before, focus, after }, state.current.word, state.current.fontSize, state.current.halfWidth);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      show(word: string) {
        state.current.word = word;
        repaint();
      },
    }),
    [repaint],
  );

  useEffect(() => {
    state.current.fontSize = fontSize;
    repaint();
  }, [fontSize, repaint]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      state.current.halfWidth = entry.contentRect.width / 2 - SIDE_MARGIN_PX;
      repaint();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [repaint]);

  return (
    <div ref={containerRef} aria-hidden className="flex w-full flex-col items-center select-none">
      <div className="h-4 w-0.5 rounded-full bg-line" />
      <div
        ref={textRef}
        className={`flex min-h-[1.25em] w-full items-baseline py-3 leading-[1.25] whitespace-pre ${font === "serif" ? "font-serif" : "font-reader"}`}
        style={{ fontSize }}
      >
        <span ref={beforeRef} className="flex-1 basis-0 text-right" />
        <span ref={focusRef} className={highlightOrp ? "text-accent" : undefined} />
        <span ref={afterRef} className="flex-1 basis-0 text-left" />
      </div>
      <div className="h-4 w-0.5 rounded-full bg-line" />
    </div>
  );
}
