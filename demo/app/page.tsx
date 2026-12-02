"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RecordedAnswer, useRecordings } from "./recorded";
import { ABSTAIN_BELOW, loadEmbedder, loadIndex, search, type Index, type Mode, type Result } from "./lib/browser-search";

const EXAMPLES = [
  "How do I limit a deque to the last few items?",
  "How can I make instances of a dataclass read-only?",
  "How do I compute the SHA-256 digest of a large file in chunks?",
  "How do I send an email with smtplib?",
];

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "hybrid", label: "hybrid", hint: "keyword and vector results merged" },
  { value: "keyword", label: "keyword", hint: "matches your words (BM25)" },
  { value: "vector", label: "vector", hint: "matches meaning (embedding model)" },
];

type Embed = (text: string) => Promise<Float32Array>;
type Load = "loading" | "ready" | "failed";

interface Outcome {
  question: string;
  results: Result[];
  similarity: number | null;
  ms: number;
  /** What actually ran: the mode, or "keyword only" when the model is not loaded. */
  ran: string;
}

export default function Home() {
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<Mode>("hybrid");
  const [status, setStatus] = useState("Loading the index (about 4 MB)...");
  const [indexState, setIndexState] = useState<Load>("loading");
  const [modelState, setModelState] = useState<Load>("loading");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [waitingFor, setWaitingFor] = useState("");
  const index = useRef<Index | null>(null);
  const embed = useRef<Embed | null>(null);
  const pending = useRef<{ q: string; m: Mode } | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const recordings = useRecordings();

  async function runNow(q: string, m: Mode) {
    if (!index.current) return;
    const t0 = performance.now();
    // The question is embedded even in keyword mode, only so the "weak match" notice can work.
    const vector = embed.current ? await embed.current(q) : null;
    const out = search(index.current, q, m, vector);
    setOutcome({
      question: q,
      results: out.results,
      similarity: out.topSimilarity,
      ms: Math.round(performance.now() - t0),
      ran: embed.current ? m : "keyword only",
    });
    setWaitingFor("");
  }

  /** Runs a search, or holds it until the index (and, outside keyword mode, the search model) has loaded. */
  function run(q: string, m: Mode) {
    if (!q.trim()) {
      input.current?.focus();
      return;
    }
    setQuestion(q);
    const modelPending = m !== "keyword" && !embed.current && modelState === "loading";
    if (!index.current || modelPending) {
      pending.current = { q, m };
      setWaitingFor(q);
      return;
    }
    void runNow(q, m);
  }

  useEffect(() => {
    let cancelled = false;
    const flush = (keywordOnly: boolean) => {
      const p = pending.current;
      if (!p || !index.current) return;
      if (!keywordOnly && p.m !== "keyword" && !embed.current) return;
      pending.current = null;
      void runNow(p.q, keywordOnly ? "keyword" : p.m);
    };
    (async () => {
      try {
        index.current = await loadIndex();
        if (cancelled) return;
        setIndexState("ready");
        setStatus(`${index.current.passages.length} passages loaded. Keyword search works now.`);
        flush(false);
      } catch (err) {
        setStatus(err instanceof Error ? err.message : "Could not load the index.");
        setIndexState("failed");
        setModelState("failed");
        setWaitingFor("");
        return;
      }
      try {
        embed.current = await loadEmbedder((s) => !cancelled && setStatus(s));
        if (cancelled) return;
        setModelState("ready");
        setStatus("Ready. Search runs in this page; your question is not sent anywhere.");
        flush(false);
      } catch {
        if (cancelled) return;
        setModelState("failed");
        setStatus("The search model could not be loaded here, so this demo is using keyword search only.");
        setMode("keyword");
        flush(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Bring new results into view when they start below the fold (on a phone they are a long way down).
  // This scrolls only this page, never a page that embeds it.
  const resultsRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = resultsRef.current;
    if (!outcome || !el) return;
    const top = el.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: window.scrollY + top - 12, behavior: smooth ? "smooth" : "auto" });
    }
  }, [outcome]);

  const lowMatch = outcome !== null && outcome.similarity !== null && outcome.similarity < ABSTAIN_BELOW;
  const recorded = recordings && outcome ? (recordings.entries.find((e) => e.question === outcome.question) ?? null) : null;
  const dot = indexState === "failed" ? "bg-red-600" : modelState === "ready" ? "bg-green-600" : modelState === "failed" ? "bg-amber-500" : "animate-pulse bg-amber-500";

  return (
    <div className="space-y-7">
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">Ask the Python docs a question</h1>
        <p className="max-w-2xl leading-relaxed text-stone-700">
          Search over 1268 passages from 30 Python standard library docs, running entirely in your browser. Each result links to the
          doc it came from{recordings ? ", and recorded questions also show a model's answer with every sentence checked against the passage it cites" : ""}.
        </p>
        <p className="text-sm text-stone-600">
          <strong className="font-semibold text-stone-800">This demo does not write answers live.</strong>{" "}
          <a href="#how-it-works" className="underline underline-offset-2 hover:text-stone-900">How this demo works</a>
        </p>
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(question, mode);
        }}
        className="space-y-3.5 rounded-xl border border-stone-300 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="space-y-2">
          <label htmlFor="q" className="block text-sm font-medium">
            Your question about the Python standard library
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="q"
              ref={input}
              type="search"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="How do I read a CSV file?"
              autoComplete="off"
              enterKeyHint="search"
              className="min-w-0 flex-1 rounded-md border border-stone-400 bg-white px-3 py-2.5 text-base outline-none placeholder:text-stone-500 focus:border-stone-900 focus:ring-2 focus:ring-stone-900/15"
            />
            <button
              type="submit"
              disabled={indexState === "failed"}
              className="rounded-md bg-stone-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
            >
              {waitingFor ? "Loading..." : "Search"}
            </button>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-stone-600">Try one of these</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                type="button"
                key={ex}
                onClick={() => run(ex, mode)}
                aria-pressed={outcome?.question === ex}
                className="rounded-full border border-stone-300 bg-stone-50 px-3 py-1.5 text-left text-[13px] leading-snug text-stone-800 hover:border-stone-500 hover:bg-white aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {recordings && (
            <div className="min-w-0 flex-1">
              <label htmlFor="recorded-q" className="mb-1 block text-xs font-medium text-stone-600">
                Or pick any of the {recordings.entries.length} questions with a recorded answer
              </label>
              <select
                id="recorded-q"
                value={recordings.entries.some((e) => e.question === outcome?.question) ? outcome!.question : ""}
                onChange={(e) => e.target.value && run(e.target.value, mode)}
                className="w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm text-stone-800"
              >
                <option value="">Pick a recorded question ({recordings.entries.length})</option>
                {recordings.entries.map((e) => (
                  <option key={e.caseId} value={e.question}>{e.question}</option>
                ))}
              </select>
            </div>
          )}
          <fieldset className="shrink-0">
            <legend className="mb-1 text-xs font-medium text-stone-600">Search mode</legend>
            <div className="inline-flex rounded-md border border-stone-300 bg-stone-100 p-0.5">
              {MODES.map((m) => {
                const disabled = m.value !== "keyword" && modelState === "failed";
                return (
                  <label
                    key={m.value}
                    title={m.hint}
                    className={`rounded px-3 py-1 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-stone-900 ${
                      mode === m.value ? "bg-white font-medium text-stone-900 shadow-sm" : "text-stone-600"
                    } ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer hover:text-stone-900"}`}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value={m.value}
                      checked={mode === m.value}
                      disabled={disabled}
                      onChange={() => {
                        setMode(m.value);
                        // re-run the last question so the modes are easy to compare
                        if (outcome) run(outcome.question, m.value);
                      }}
                      className="sr-only"
                    />
                    {m.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>

        <div className="flex flex-col gap-1 border-t border-stone-200 pt-3 text-xs text-stone-600 sm:flex-row sm:justify-between sm:gap-4">
          <p className="flex items-start gap-2" role="status">
            <span className={`mt-1 inline-block size-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
            <span className={indexState === "failed" ? "text-red-700" : ""}>{status}</span>
          </p>
          <p className="pl-4 sm:pl-0 sm:text-right">
            <span className="font-medium">{mode}:</span> {MODES.find((m) => m.value === mode)!.hint}
          </p>
        </div>
      </form>

      {waitingFor && (
        <p className="flex items-center gap-2 rounded-md border border-stone-200 bg-white p-4 text-sm text-stone-700" role="status">
          <span className="inline-block size-2 animate-pulse rounded-full bg-amber-500" aria-hidden="true" />
          Searching for &quot;{waitingFor}&quot; as soon as the search model has loaded...
        </p>
      )}

      {outcome && !waitingFor && (
        <section ref={resultsRef} className="scroll-mt-3 space-y-5" aria-label="Results">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-lg font-semibold">&quot;{outcome.question}&quot;</h2>
            <p className="text-xs text-stone-600">
              {outcome.results.length} passages in {outcome.ms} ms ({outcome.ran})
            </p>
          </div>

          {lowMatch && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm">
              <p className="font-medium">I couldn&apos;t find this in the docs.</p>
              <p className="mt-1 text-xs text-stone-700">
                The closest passage scored {outcome.similarity!.toFixed(2)} for similarity, under the {ABSTAIN_BELOW} cut-off. The nearest
                passages are shown anyway.
              </p>
            </div>
          )}

          {recorded && recordings && <RecordedAnswer key={recorded.caseId} entry={recorded} data={recordings} />}

          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold">Passages the search found</h3>
              <p className="text-xs text-stone-600">Found in this page just now. These are the passages an answer would cite.</p>
            </div>
            {outcome.results.length === 0 ? (
              <p className="rounded-md border border-stone-200 bg-white p-4 text-sm text-stone-700">
                No passage shares a word with this question. Try other words, or switch to hybrid or vector search.
              </p>
            ) : (
              <ol className="space-y-3">
                {outcome.results.map((r, i) => (
                  <PassageCard key={`${outcome.question}-${outcome.ran}-${r.passage.id}`} result={r} rank={i + 1} />
                ))}
              </ol>
            )}
          </div>
        </section>
      )}

      <section id="how-it-works" className="scroll-mt-6 space-y-2 border-t border-stone-200 pt-6 text-sm leading-relaxed">
        <h2 className="font-semibold">How this demo works</h2>
        <p className="text-stone-700">
          Search over 1268 passages from 30 Python standard library docs, running entirely in your browser. The index and
          the passage vectors were computed ahead of time and are static files; your question is turned into a vector in
          this page by the same small model the full app uses (the 8-bit version).
        </p>
        <p className="text-stone-700">
          <strong>This demo does not write answers live.</strong> That needs an Anthropic API key, so the search shows the
          passages an answer would cite. When the closest passage is a weak match it says the docs may not cover the question,
          the same cut-off the full app uses to refuse. Run the full app to get citation-checked answers.
        </p>
        <p className="text-stone-700">
          The <Link href="/eval/" className="underline underline-offset-2">eval results</Link> show how well the search and the checks did on a
          hand-labelled question set, and the <Link href="/traces/" className="underline underline-offset-2">trace viewer</Link> shows where the
          time goes in one answer.
        </p>
      </section>
    </div>
  );
}

function PassageCard({ result, rank }: { result: Result; rank: number }) {
  const [expanded, setExpanded] = useState(false);
  const long = result.passage.text.length > 420 || result.passage.text.split("\n").length > 7;
  const id = `passage-${rank}`;
  return (
    <li className="rounded-lg border border-stone-200 bg-white p-3 text-sm sm:p-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <a href={result.passage.url} className="group flex min-w-0 items-baseline gap-2 font-medium" target="_blank" rel="noreferrer">
          <span className="shrink-0 rounded bg-stone-900 px-1.5 text-xs leading-5 text-white">{rank}</span>
          <span className="underline decoration-stone-400 underline-offset-2 group-hover:decoration-stone-900">
            {result.passage.doc}: {result.passage.section}
          </span>
        </a>
        <span className="shrink-0 text-xs text-stone-600 tabular-nums">
          {result.similarity !== null ? `similarity ${result.similarity.toFixed(2)}` : `score ${result.score.toFixed(2)}`}
        </span>
      </div>
      <div className="relative">
        <pre
          id={id}
          className={`overflow-x-auto font-mono text-xs leading-relaxed whitespace-pre-wrap text-stone-700 ${long && !expanded ? "max-h-32 overflow-y-hidden" : ""}`}
        >
          {result.passage.text}
        </pre>
        {long && !expanded && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white" aria-hidden="true" />}
      </div>
      {long && (
        <button
          type="button"
          onClick={() => setExpanded((x) => !x)}
          aria-expanded={expanded}
          aria-controls={id}
          className="mt-2 rounded text-xs font-medium text-stone-700 underline underline-offset-2 hover:text-stone-900"
        >
          {expanded ? "Show less" : "Show the whole passage"}
        </button>
      )}
    </li>
  );
}
