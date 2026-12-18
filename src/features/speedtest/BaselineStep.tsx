"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Page";
import { splitWords } from "@/lib/text";
import type { Passage } from "./passages";

interface BaselineStepProps {
  passage: Passage;
  onDone: (durationMs: number, wpm: number) => void;
}

/** Time the user reads the passage as normal text; time spent with the tab hidden does not count. */
export function BaselineStep({ passage, onDone }: BaselineStepProps) {
  const [isReading, setIsReading] = useState(false);
  const visibleSince = useRef<number | null>(null);
  const accumulated = useRef(0);

  useEffect(() => {
    if (!isReading) return;
    visibleSince.current = performance.now();
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && visibleSince.current !== null) {
        accumulated.current += performance.now() - visibleSince.current;
        visibleSince.current = null;
      } else if (document.visibilityState === "visible" && visibleSince.current === null) {
        visibleSince.current = performance.now();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [isReading]);

  const finish = () => {
    const now = performance.now();
    const total = accumulated.current + (visibleSince.current === null ? 0 : now - visibleSince.current);
    const durationMs = Math.max(1, Math.round(total));
    const words = splitWords(passage.text).length;
    onDone(durationMs, Math.round(words / (durationMs / 60000)));
  };

  if (!isReading) {
    return (
      <Card>
        <h2 className="text-lg font-semibold tracking-tight">Warm-up: read normally</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          Read the next passage the way you usually read, at your natural pace, then press &quot;I&apos;ve finished reading&quot;. We time
          you, then ask 5 questions.
        </p>
        <Button size="lg" className="mt-4 w-full sm:w-auto" onClick={() => setIsReading(true)}>
          Start reading
        </Button>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold tracking-tight">{passage.title}</h2>
      <div className="mt-3 space-y-4 font-serif text-[19px] leading-relaxed">
        {passage.text.split("\n\n").map((paragraph) => (
          <p key={paragraph.slice(0, 40)}>{paragraph}</p>
        ))}
      </div>
      <Button size="lg" className="mt-6 w-full sm:w-auto" onClick={finish}>
        I&apos;ve finished reading
      </Button>
    </Card>
  );
}
