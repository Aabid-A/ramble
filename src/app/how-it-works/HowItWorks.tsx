"use client";
// The How it works view: one stage's diagram, a short explanation and the last
// ramble flowing through it. "Back to Ramble", Esc and the browser's back all
// return to the main screen with the stage panel open.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { RambleRecord } from "@/lib/history/types";

import { Diagram } from "./Diagram";
import {
  LEARN_STAGES,
  exampleFor,
  scoreOf,
  type SegmentExample,
  type StageSlug,
} from "./example";
import type { Lesson } from "./learn";
import { sampleRamble } from "./sample";
import { PANEL_KEY } from "../_components/stage-panel/panel-state";

type Loaded =
  | { state: "loading" }
  | { state: "real"; record: RambleRecord }
  | { state: "sample"; why: string };

function useLastRamble(): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    let cancelled = false;
    const sample = (why: string) =>
      !cancelled && setLoaded({ state: "sample", why });
    fetch("/api/stats/last")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((body: { ramble: RambleRecord | null; historyOn?: boolean }) => {
        if (body.historyOn === false)
          return sample("History is off, so Ramble keeps no ramble to show.");
        if (!body.ramble)
          return sample("You have no ramble yet. Start one and it shows here.");
        if (!cancelled) setLoaded({ state: "real", record: body.ramble });
      })
      .catch(() => sample("Your last ramble could not be read."));
    return () => {
      cancelled = true;
    };
  }, []);
  return loaded;
}

const fixed = (n: number) => n.toFixed(2);

function SegmentTable({ segment }: { segment: SegmentExample }) {
  const repos = segment.top.map((t) => t.repo);
  return (
    <div className="hw-scroll">
      <table className="hw-table">
        <thead>
          <tr>
            <th scope="col">Word</th>
            <th scope="col">Code</th>
            <th scope="col">Matched in</th>
            {repos.map((r) => (
              <th key={r} scope="col">
                {r}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {segment.rows.map((row, i) => (
            <tr key={i}>
              <th scope="row" className="hw-word">
                {row.heard}
              </th>
              <td className="hw-mono">{row.code}</td>
              <td className="hw-mono">{row.matchedIn}</td>
              {repos.map((r) => (
                <td key={r} className="hw-num">
                  {r === row.repo ? fixed(row.weight) : "—"}
                </td>
              ))}
            </tr>
          ))}
          {segment.rows.length === 0 && (
            <tr>
              <td colSpan={3 + repos.length} className="hw-mono">
                No word matched any repo.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              Sum
            </th>
            {repos.map((r) => (
              <td key={r} className="hw-num">
                {fixed(scoreOf(segment, r))}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function RepoExample({ segments }: { segments: SegmentExample[] }) {
  const [index, setIndex] = useState(0);
  const segment = segments[index] ?? segments[0];
  if (!segment) return <p className="hw-muted">No segments were matched.</p>;
  const [first, second] = segment.top;
  return (
    <>
      <div className="hw-tabs" role="group" aria-label="Segment">
        {segments.map((_, i) => (
          <button
            key={i}
            type="button"
            className="label hw-tab"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            Segment {i + 1}
          </button>
        ))}
      </div>
      <p className="hw-quote">“{segment.text}”</p>
      <SegmentTable segment={segment} />
      <p className="label hw-result">
        {segment.status === "clear" && first
          ? `Clear winner: ${first.repo} at ${fixed(first.score)}${second ? `, ${fixed(first.score - second.score)} ahead of ${second.repo}` : ""}`
          : "Close: the drafting call decides, and Ramble asks you if it can’t"}
      </p>
    </>
  );
}

export function HowItWorks({
  stage,
  lesson,
}: {
  stage: StageSlug;
  lesson: Lesson;
}) {
  const router = useRouter();
  const loaded = useLastRamble();
  const index = LEARN_STAGES.findIndex((s) => s.slug === stage);
  const title = LEARN_STAGES[index].title;

  // The main screen reads this and opens the stage panel.
  useEffect(() => {
    sessionStorage.setItem(PANEL_KEY, "open");
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) router.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const record =
    loaded.state === "real"
      ? loaded.record
      : loaded.state === "sample"
        ? sampleRamble
        : null;
  const example = record ? exampleFor(record, stage) : null;

  return (
    <div className="hw">
      <header className="hw-top">
        <Link href="/" className="label hw-back">
          ← Back to Ramble
        </Link>
        <p className="label hw-hint">How it works · Esc to go back</p>
      </header>
      <div className="hw-body">
        <nav className="hw-nav" aria-label="Stages">
          <p className="label hw-muted">Stages</p>
          <ol>
            {LEARN_STAGES.map((s, i) => (
              <li key={s.slug}>
                <Link
                  href={`/how-it-works/${s.slug}`}
                  replace
                  className="label hw-nav-link"
                  aria-current={s.slug === stage ? "page" : undefined}
                >
                  <span className="hw-muted">{i + 1}</span> {s.title}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
        <main className="hw-main">
          <p className="label hw-muted">
            Stage {index + 1} of {LEARN_STAGES.length}
          </p>
          <h1 className="hw-title">{title}</h1>
          <div className="hw-explain">
            {lesson.explanation.split("\n\n").map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          {lesson.diagram && <Diagram source={lesson.diagram} />}

          <section className="hw-example" aria-labelledby="hw-last">
            <h2 className="label" id="hw-last">
              {loaded.state === "sample" ? "Sample ramble" : "Your last ramble"}
              {loaded.state === "sample" && (
                <span className="hw-badge">Sample</span>
              )}
            </h2>
            {loaded.state === "sample" && (
              <p className="hw-muted" role="status">
                {loaded.why} This is a sample.
              </p>
            )}
            {loaded.state === "loading" && (
              <p className="hw-muted" aria-busy="true">
                Reading your last ramble…
              </p>
            )}
            {example?.kind === "repo" && (
              <RepoExample segments={example.segments} />
            )}
            {example?.kind === "text" && (
              <dl className="hw-io">
                <dt className="label">In</dt>
                <dd>{example.input || "—"}</dd>
                <dt className="label">Out</dt>
                <dd>{example.output || "—"}</dd>
              </dl>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
