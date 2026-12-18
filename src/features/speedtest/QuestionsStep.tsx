"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Page";
import type { Passage } from "./passages";

const LETTERS = ["A", "B", "C", "D"] as const;

interface QuestionsStepProps {
  passage: Passage;
  onSubmit: (correct: number, total: number) => void;
}

/** All questions at once; the passage itself is never shown here. */
export function QuestionsStep({ passage, onSubmit }: QuestionsStepProps) {
  const [answers, setAnswers] = useState<ReadonlyArray<number | null>>(() => passage.questions.map(() => null));
  const answeredCount = answers.filter((answer) => answer !== null).length;
  const isComplete = answeredCount === passage.questions.length;

  const choose = (questionIndex: number, optionIndex: number) =>
    setAnswers((current) => current.map((value, i) => (i === questionIndex ? optionIndex : value)));

  const submit = () => {
    if (!isComplete) return;
    const correct = passage.questions.filter((question, i) => answers[i] === question.answer).length;
    onSubmit(correct, passage.questions.length);
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p className="text-[15px] text-muted">Answer from memory. You can&apos;t go back to the passage.</p>
      {passage.questions.map((question, questionIndex) => (
        <Card key={question.prompt}>
          <fieldset>
            <legend className="mb-3 text-[16px] font-semibold">
              {questionIndex + 1}. {question.prompt}
            </legend>
            <div className="space-y-2">
              {question.options.map((option, optionIndex) => (
                <label
                  key={option}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2.5 text-[15px] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                    answers[questionIndex] === optionIndex ? "border-accent bg-accent-soft" : "border-line hover:bg-surface-2"
                  }`}
                >
                  <input
                    type="radio"
                    name={`q${questionIndex}`}
                    className="sr-only"
                    checked={answers[questionIndex] === optionIndex}
                    onChange={() => choose(questionIndex, optionIndex)}
                  />
                  <span aria-hidden className="w-5 shrink-0 font-semibold text-muted">
                    {LETTERS[optionIndex]}
                  </span>
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </Card>
      ))}
      <div className="flex items-center gap-4">
        <Button type="submit" size="lg" disabled={!isComplete}>
          Submit answers
        </Button>
        <span className="text-sm text-muted" aria-live="polite">
          {answeredCount} of {passage.questions.length} answered
        </span>
      </div>
    </form>
  );
}
