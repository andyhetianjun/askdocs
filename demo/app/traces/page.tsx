"use client";

import { useEffect, useMemo, useState } from "react";
import { BASE } from "../lib/browser-search";

interface AnyValue {
  stringValue?: string;
  intValue?: string | number;
  doubleValue?: number;
  boolValue?: boolean;
  arrayValue?: { values: AnyValue[] };
}
interface Span {
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes?: { key: string; value: AnyValue }[];
  status?: { code?: number };
}
interface Doc {
  resourceSpans?: { scopeSpans?: { spans?: Span[] }[] }[];
}
interface Trace {
  id: string;
  label: string;
  source: "recorded" | "sample run";
  model: string;
  otlp: Doc;
}

const flat = (doc: Doc): Span[] => (doc.resourceSpans ?? []).flatMap((rs) => (rs.scopeSpans ?? []).flatMap((ss) => ss.spans ?? []));
const show = (v: AnyValue): string =>
  v.stringValue ?? String(v.intValue ?? v.doubleValue ?? v.boolValue ?? v.arrayValue?.values.map(show).join(", ") ?? "");
const attrsOf = (s: Span): Record<string, string> => Object.fromEntries((s.attributes ?? []).map((a) => [a.key, show(a.value)]));
const fmt = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms.toFixed(1)} ms`);

/** Parents first, children in start order, with a depth for indenting. */
function ordered(spans: Span[]): { span: Span; depth: number }[] {
  const ids = new Set(spans.map((s) => s.spanId));
  const kids = new Map<string, Span[]>();
  for (const s of spans) {
    const key = s.parentSpanId && ids.has(s.parentSpanId) ? s.parentSpanId : "";
    kids.set(key, [...(kids.get(key) ?? []), s]);
  }
  const out: { span: Span; depth: number }[] = [];
  const walk = (parent: string, depth: number) => {
    const list = (kids.get(parent) ?? []).sort((a, b) => Number(BigInt(a.startTimeUnixNano) - BigInt(b.startTimeUnixNano)));
    for (const s of list) {
      out.push({ span: s, depth });
      walk(s.spanId, depth + 1);
    }
  };
  walk("", 0);
  return out;
}

const LEGEND: { op: string; label: string }[] = [
  { op: "invoke_workflow", label: "whole answer" },
  { op: "retrieval", label: "search" },
  { op: "embeddings", label: "turning the question into a vector" },
  { op: "chat", label: "model call" },
];

const COLORS: Record<string, string> = {
  invoke_workflow: "#c9c4bb",
  chat: "#7c5cd6",
  retrieval: "#0f6fa8",
  embeddings: "#0f8a80",
};

function Waterfall({ doc }: { doc: Doc }) {
  const [picked, setPicked] = useState<Span | null>(null);
  const spans = flat(doc);
  if (spans.length === 0) return <p className="text-sm text-stone-600">No spans.</p>;
  const t0 = spans.reduce((m, s) => (BigInt(s.startTimeUnixNano) < m ? BigInt(s.startTimeUnixNano) : m), BigInt(spans[0]!.startTimeUnixNano));
  const t1 = spans.reduce((m, s) => (BigInt(s.endTimeUnixNano) > m ? BigInt(s.endTimeUnixNano) : m), t0);
  const total = Math.max(Number(t1 - t0), 1);
  const detail = picked ? attrsOf(picked) : null;
  return (
    <div>
      <div className="rounded border border-stone-200 bg-white">
        {ordered(spans).map(({ span, depth }) => {
          const a = attrsOf(span);
          const start = Number(BigInt(span.startTimeUnixNano) - t0);
          const dur = Number(BigInt(span.endTimeUnixNano) - BigInt(span.startTimeUnixNano));
          const color = a["error.type"] ? "#c0392b" : (COLORS[a["gen_ai.operation.name"] ?? ""] ?? "#78716c");
          return (
            <button
              type="button"
              key={span.spanId}
              onClick={() => setPicked(span)}
              aria-pressed={picked === span}
              style={{ display: "grid", gridTemplateColumns: "clamp(6rem, 40%, 14rem) 1fr 4rem" }}
              className={`w-full items-center gap-2 border-b border-stone-100 px-2 py-1.5 text-left text-xs last:border-b-0 hover:bg-stone-50 ${picked === span ? "bg-stone-100 font-medium" : ""}`}
            >
              <span className="truncate" style={{ paddingLeft: `${depth * 0.9}rem` }} title={span.name}>{span.name}</span>
              <span style={{ position: "relative", display: "block", height: "0.8rem", background: "#ece9e4", borderRadius: 3 }}>
                <span
                  style={{ background: color, position: "absolute", top: 0, bottom: 0, minWidth: 3, borderRadius: 3, left: `${(start / total) * 100}%`, width: `${(dur / total) * 100}%` }}
                />
              </span>
              <span className="text-right text-stone-600">{fmt(dur / 1e6)}</span>
            </button>
          );
        })}
      </div>
      <pre className="mt-3 overflow-x-auto rounded-md border border-stone-200 bg-stone-100 p-3 text-xs" aria-live="polite">
        {picked && detail
          ? `${picked.name}\n${Object.entries(detail).map(([k, v]) => `${k} = ${v}`).join("\n")}`
          : "Click a bar (or tab to it and press Enter) to see its attributes."}
      </pre>
    </div>
  );
}

export default function TracesPage() {
  const [traces, setTraces] = useState<Trace[] | null>(null);
  const [error, setError] = useState("");
  const [index, setIndex] = useState(0);
  const [own, setOwn] = useState<{ name: string; doc: Doc } | null>(null);

  useEffect(() => {
    fetch(`${BASE}/data/traces.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Trace[]>) : Promise.reject(new Error("traces.json not found"))))
      .then((list) => {
        setTraces(list);
        // a link like /traces/#sample-q33 opens that trace
        const wanted = list.findIndex((t) => t.id === window.location.hash.slice(1));
        // otherwise start on a sample run of the full pipeline, which shows every step
        const firstSample = list.findIndex((t) => t.source === "sample run");
        if (wanted >= 0) setIndex(wanted);
        else if (firstSample >= 0) setIndex(firstSample);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load traces."));
  }, []);

  const current = traces?.[index];
  const note = useMemo(
    () =>
      current?.source === "recorded"
        ? `Recorded from ${current.model}. Two spans only: the recording keeps when the model was shown its prompt and when the answer was saved, and nothing in between, so there is no retrieval timing or token count.`
        : `Sample run of the real pipeline with tracing on (offline quoting generator, not a language model, so no tokens). Timings are from one laptop.`,
    [current],
  );

  async function load(file: File | undefined) {
    if (!file) return;
    const text = (await file.text()).trim();
    try {
      const docs = text.split("\n").map((l) => JSON.parse(l) as Doc);
      setOwn({ name: file.name, doc: { resourceSpans: docs.flatMap((d) => d.resourceSpans ?? []) } });
      setError("");
    } catch {
      setError(`${file.name} is not a trace file: each line should be one OTLP JSON document.`);
    }
  }

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Trace viewer</h1>
        <p className="text-sm text-stone-700">
          Where the time goes in one answer. Each bar is a span: a timed step of the pipeline, named with the OpenTelemetry GenAI
          conventions. Every trace is labelled by where it came from.
        </p>
      </header>
      {error && <p className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!traces && !error && <p className="text-sm text-stone-600">Loading traces...</p>}
      {traces && (
        <>
          <div className="space-y-1">
            <label htmlFor="trace" className="block text-sm font-medium">Trace</label>
            <select
              id="trace"
              className="w-full max-w-full rounded-md border border-stone-300 bg-white px-2 py-2 text-sm"
              value={index}
              onChange={(e) => {
                setIndex(Number(e.target.value));
                setOwn(null);
              }}
            >
              {(["sample run", "recorded"] as const).map((source) => {
                const items = traces.map((t, i) => ({ t, i })).filter(({ t }) => t.source === source);
                if (items.length === 0) return null;
                return (
                  <optgroup key={source} label={source === "sample run" ? "Sample runs of the pipeline" : "Recorded answers"}>
                    {items.map(({ t, i }) => (
                      <option key={t.id} value={i}>
                        [{t.source}] {t.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>
          <p className="text-xs leading-relaxed text-stone-600">{own ? `Your file: ${own.name}` : note}</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600" aria-label="Colour key">
            {LEGEND.map((l) => (
              <li key={l.op} className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: COLORS[l.op] }} aria-hidden="true" />
                <code>{l.op}</code> {l.label}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: "#78716c" }} aria-hidden="true" />
              other steps
            </li>
            <li className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: "#c0392b" }} aria-hidden="true" />
              error
            </li>
          </ul>
          {own ? <Waterfall key={own.name} doc={own.doc} /> : current && <Waterfall key={current.id} doc={current.otlp} />}
          <div className="space-y-1 rounded-md border border-dashed border-stone-300 p-3 text-xs text-stone-600">
            <label htmlFor="own-trace" className="block font-medium text-stone-700">Open your own trace file</label>
            <input
              id="own-trace"
              type="file"
              accept=".json,.jsonl"
              onChange={(e) => void load(e.target.files?.[0])}
              className="block w-full text-xs file:mr-3 file:rounded-md file:border file:border-stone-300 file:bg-white file:px-3 file:py-1.5 file:text-stone-800 hover:file:bg-stone-50"
            />
            <p>The file the code writes with ASKDOCS_TRACE=1.</p>
          </div>
        </>
      )}
    </div>
  );
}
