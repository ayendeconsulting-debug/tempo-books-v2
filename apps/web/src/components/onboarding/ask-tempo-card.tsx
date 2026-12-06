'use client';

import { Sparkles } from 'lucide-react';
import { Card } from '@tempo/ui/card';

/** Open Ask Tempo (the AI panel in the top bar) with a question, from anywhere. */
export const ASK_TEMPO_EVENT = 'tempo:ask';
export function askTempo(question?: string) {
  window.dispatchEvent(new CustomEvent(ASK_TEMPO_EVENT, { detail: { question } }));
}

const QUESTIONS = ['What should I do next?', 'How do I send an invoice?', 'How do I connect my bank?'];

/** Phase 40.10 — Home card: Ask Tempo knows your setup progress. */
export function AskTempoCard({ questions = QUESTIONS }: { questions?: string[] }) {
  return (
    <Card className="flex h-full flex-col gap-3 p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-teal-muted text-accent-teal" aria-hidden="true">
          <Sparkles className="h-4 w-4" />
        </span>
        <h2 className="text-sm font-semibold text-foreground">Ask Tempo</h2>
        <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground lg:inline">Ctrl K</kbd>
      </div>
      <p className="text-sm text-muted-foreground">Stuck? Ask in plain words. Tempo knows where you are in setup and links you to the right screen.</p>
      <div className="mt-auto flex flex-wrap gap-2">
        {questions.map((q) => (
          <button key={q} type="button" onClick={() => askTempo(q)}
            className="min-h-10 rounded-full border border-border px-3 text-left text-sm text-foreground transition-colors hover:border-accent-teal hover:bg-accent-teal-muted">
            {q}
          </button>
        ))}
      </div>
    </Card>
  );
}
