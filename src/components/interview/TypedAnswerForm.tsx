"use client";

import { useId, useState } from "react";
import { Keyboard, Mic } from "lucide-react";

export const MAX_TYPED_ANSWER_CHARS = 20_000; // same limit as the server's turn schema

/** Words in `text`, for the live count under the box. */
export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

interface TypedAnswerFormProps {
  onSubmit: (text: string) => void;
  /** Back to the microphone button. */
  onUseMicrophone: () => void;
}

/** Text-answer mode (PRD 1.5 accessibility): the same question, answered by typing. */
export function TypedAnswerForm({ onSubmit, onUseMicrophone }: TypedAnswerFormProps) {
  const [text, setText] = useState("");
  const id = useId();
  const words = countWords(text);

  return (
    <form
      className="w-full max-w-2xl flex flex-col gap-3 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text.trim());
      }}
    >
      <label htmlFor={id} className="text-sm font-medium text-foreground flex items-center gap-2">
        <Keyboard className="w-4 h-4 text-primary" aria-hidden="true" />
        Type your answer
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_TYPED_ANSWER_CHARS}
        rows={7}
        autoFocus
        className="w-full bg-background border border-input rounded-xl px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring"
      />
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {words} {words === 1 ? "word" : "words"}
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={!text.trim()}
          className="px-6 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Submit answer
        </button>
        <button
          type="button"
          onClick={onUseMicrophone}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-foreground font-medium hover:bg-muted transition"
        >
          <Mic className="w-4 h-4" aria-hidden="true" />
          Use microphone instead
        </button>
      </div>
    </form>
  );
}
