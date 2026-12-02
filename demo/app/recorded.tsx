"use client";

import { useEffect, useState } from "react";
import { BASE } from "./lib/browser-search";

interface Sentence {
  text: string;
  cited: number[];
  status: "supported" | "unsupported" | "uncited" | "bad_citation";
}

export interface Entry {
  caseId: string;
  question: string;
  answerable: boolean;
  abstained: boolean;
  answer: string;
  sentences: Sentence[];
  passages: { n: number; doc: string; section: string; url: string; text: string }[];
  topSimilarity: number;
  recordedAt: string;
}

export interface Recorded {
  model: string;
  verifier: string;
  entries: Entry[];
}

const STATUS: Record<Sentence["status"], { label: string; cls: string; bar: string }> = {
  supported: { label: "kept", cls: "border-green-300 bg-green-50 text-green-900", bar: "border-l-green-600" },
  unsupported: { label: "dropped: the cited passage does not say this", cls: "border-red-300 bg-red-50 text-red-900", bar: "border-l-red-600" },
  uncited: { label: "dropped: no citation", cls: "border-red-300 bg-red-50 text-red-900", bar: "border-l-red-600" },
  bad_citation: { label: "dropped: cites a passage that was not given", cls: "border-red-300 bg-red-50 text-red-900", bar: "border-l-red-600" },
};

/** Loads the answers that were recorded once from a model. Stays null when no recordings were built into the demo. */
export function useRecordings(): Recorded | null {
  const [data, setData] = useState<Recorded | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE}/data/recordings.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Recorded>) : null))
      .then((d) => {
        if (cancelled || !d || !Array.isArray(d.entries) || d.entries.length === 0) return;
        setData(d);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return data;
}

/** One recorded answer: each sentence with its citations and the checker's verdict, and the passages the model was given. */
export function RecordedAnswer({ entry, data }: { entry: Entry; data: Recorded }) {
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState<number | null>(null);
  const kept = entry.sentences.filter((s) => s.status === "supported").length;

  function showPassage(n: number) {
    setOpen(true);
    setFlash(n);
    // wait for the details element to open before scrolling to the passage
    requestAnimationFrame(() => document.getElementById(`given-${entry.caseId}-${n}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  return (
    <article className="overflow-hidden rounded-lg border border-stone-300 bg-white text-sm shadow-sm" aria-label="Recorded answer">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-stone-200 bg-stone-100/70 px-4 py-2.5">
        <h3 className="font-semibold">Recorded answer</h3>
        <p className="text-xs text-stone-600">
          Recorded once from Claude Sonnet 5.5 on {entry.recordedAt.slice(0, 10)}; not a live call
        </p>
      </header>

      <div className="space-y-3 p-4">
        {entry.abstained ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 leading-relaxed">{entry.answer}</p>
        ) : (
          <ul className="space-y-2">
            {entry.sentences.map((s, i) => (
              <li key={i} className={`flex flex-col gap-1.5 rounded-r-md border-l-4 bg-stone-50 py-2 pr-3 pl-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 ${STATUS[s.status].bar}`}>
                <p className={`leading-relaxed ${s.status === "supported" ? "" : "text-stone-600"}`}>
                  {s.text}
                  {s.cited.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => showPassage(n)}
                      className="ml-1 rounded px-0.5 font-medium text-stone-600 underline decoration-stone-400 underline-offset-2 hover:text-stone-900"
                      aria-label={`Show passage ${n}`}
                    >
                      [{n}]
                    </button>
                  ))}
                </p>
                <span className={`self-start rounded border px-1.5 py-0.5 text-xs sm:max-w-[40%] sm:shrink-0 ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
              </li>
            ))}
          </ul>
        )}

        <p className="text-sm font-medium">
          Verdict:{" "}
          {entry.abstained
            ? entry.answerable
              ? "the model refused, but the docs do cover this question."
              : "the model refused, and the docs do not cover this question."
            : `${kept} of ${entry.sentences.length} sentences kept.${entry.answerable ? "" : " The docs do not cover this question, so any answer here is unsupported by the right material."}`}
        </p>
        <p className="text-xs text-stone-600">
          Closest passage similarity {entry.topSimilarity.toFixed(2)}.{" "}
          {entry.answerable ? "The docs cover this question." : "The docs do not cover this question."}
        </p>

        <details className="group rounded-md border border-stone-200" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary className="cursor-pointer rounded-md px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50">
            The {entry.passages.length} passages the model was given
          </summary>
          <ol className="space-y-2 px-3 pb-3">
            {entry.passages.map((p) => (
              <li
                key={p.n}
                id={`given-${entry.caseId}-${p.n}`}
                className={`scroll-mt-4 rounded-md border p-2 text-xs transition-colors ${flash === p.n ? "border-stone-500 bg-amber-50" : "border-stone-200"}`}
              >
                <a href={p.url} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
                  [{p.n}] {p.doc}: {p.section}
                </a>
                <pre className="mt-1 max-h-40 overflow-auto font-mono whitespace-pre-wrap text-stone-700">{p.text}</pre>
              </li>
            ))}
          </ol>
        </details>

        <details className="text-xs text-stone-600">
          <summary className="cursor-pointer font-medium text-stone-700">How this answer was recorded and checked</summary>
          <p className="mt-2 leading-relaxed">
            Recorded once from Claude Sonnet 5.5 through a recording harness (each question run by a separate fresh session); not a live
            call. The model was given the question and the five passages the search returned, and wrote a cited answer or said it
            could not find one. The checker then compared each sentence with the passage it cites ({data.verifier}).
          </p>
        </details>
      </div>
    </article>
  );
}
