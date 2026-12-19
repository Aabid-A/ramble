// The small pieces around the voice visual: repo strip, stats line, stage
// panel, the update list and the drafts under review.
import type { Item, Ramble, Repo, Update } from "./api";

const shortName = (repo: string) => repo.split("/").pop() ?? repo;

/** Others shown by name after the focused repos; the rest are a count. */
const OTHERS_SHOWN = 4;

export function RepoStrip({ repos }: { repos: Repo[] | null }) {
  if (!repos) return <p className="label ms-strip">Watching …</p>;
  const focused = repos.filter((r) => r.focused);
  const others = repos.filter((r) => !r.focused);
  const shown = others.slice(0, OTHERS_SHOWN);
  const name = (r: Repo) => (
    <li
      key={r.fullName}
      className={r.checkError ? "ms-repo ms-repo-failed" : "ms-repo"}
      title={r.checkError ?? r.fullName}
      tabIndex={0}
    >
      {r.checkError ?? r.name}
    </li>
  );
  return (
    <div className="label ms-strip" aria-label="Watched repos">
      <span>Watching {repos.length}</span>
      {focused.length > 0 && (
        <ul className="ms-strip-group ms-focus" aria-label="Focus">
          <li aria-hidden="true">Focus</li>
          {focused.map(name)}
        </ul>
      )}
      {shown.length > 0 && (
        <ul className="ms-strip-group">
          {shown.map(name)}
          {others.length > shown.length && (
            <li>+{others.length - shown.length}</li>
          )}
        </ul>
      )}
    </div>
  );
}

export type Stats = {
  catchUpMs: number | null;
  toDraftsMs: number | null;
  tokens: number | null;
};

const seconds = (ms: number | null) =>
  ms === null ? "—" : `${(ms / 1000).toFixed(1)}s`;

/** The five goal numbers, measured in this session; history fills the first two later. */
export function StatsLine({ stats }: { stats: Stats }) {
  return (
    <p className="label ms-stats">
      <span className="ms-stat-wide">Right repo —</span>
      <span className="ms-stat-wide">Right draft —</span>
      <span>Catch up {seconds(stats.catchUpMs)}</span>
      <span>To drafts {seconds(stats.toDraftsMs)}</span>
      <span className="ms-stat-wide">
        Tokens {stats.tokens === null ? "—" : stats.tokens.toLocaleString("en")}
      </span>
    </p>
  );
}

export type StageRow = { name: string; ms: number; output: string };

export const STAGES = [
  "transcription",
  "cleaning",
  "splitting",
  "repo matching",
  "issue matching",
  "drafting",
  "speech",
];

export function StagePanel({
  open,
  onToggle,
  rows,
  current,
}: {
  open: boolean;
  onToggle: () => void;
  rows: StageRow[];
  current: string | null;
}) {
  return (
    <aside className="ms-rail" data-open={open}>
      <button
        type="button"
        className="label ms-rail-toggle"
        aria-expanded={open}
        aria-controls="stage-panel"
        onClick={onToggle}
      >
        Stages {open ? "‹" : "›"}
        {current && <span className="ms-rail-current"> · {current}</span>}
      </button>
      {open && (
        <div id="stage-panel" className="ms-rail-body">
          {rows.length === 0 ? (
            <p className="ms-muted">
              Your first ramble&apos;s stages show up here.
            </p>
          ) : (
            <ol className="ms-stage-list">
              {STAGES.map((stage) => {
                const row = rows.find((r) => r.name === stage);
                return (
                  <li key={stage}>
                    <p className="label">
                      {stage}
                      {row && ` · ${Math.round(row.ms)} ms`}
                    </p>
                    <p className="ms-stage-output">{row ? row.output : "—"}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </aside>
  );
}

const PARTS = [
  ["needs-you", "Needs you"],
  ["in-flight", "In flight"],
  ["done", "Done"],
] as const;

export function UpdateList({
  update,
  playing,
  sent,
}: {
  update: Update;
  playing: Item | null;
  sent: Set<string>;
}) {
  return (
    <section className="ms-panel" aria-label="Update">
      <p className="label">Update</p>
      {update.items.length === 0 && (
        <p className="ms-reading">{update.countLine}</p>
      )}
      {PARTS.map(([part, title]) => {
        const items = update.items.filter((i) => i.part === part);
        if (items.length === 0) return null;
        return (
          <div key={part} className="ms-part">
            <h2 className="label">
              {title} · {items.length}
            </h2>
            <ol>
              {items.map((item) => (
                <li
                  key={item.sentence}
                  className="ms-item"
                  aria-current={item === playing ? "true" : undefined}
                >
                  {"url" in item ? (
                    <a href={item.url} target="_blank" rel="noreferrer">
                      {item.sentence}
                    </a>
                  ) : (
                    item.sentence
                  )}
                  {sent.has(item.sentence) && (
                    <span className="label ms-sent"> Sent</span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        );
      })}
      {update.unchecked.map((repo) => (
        <p key={repo} className="ms-muted">
          Couldn&apos;t check {repo}
        </p>
      ))}
    </section>
  );
}

export function DraftsPanel({
  ramble,
  busy,
  onFile,
  onDrop,
  onRedo,
}: {
  ramble: Ramble;
  busy: boolean;
  onFile: () => void;
  onDrop: (n: number) => void;
  onRedo: (n: number) => void;
}) {
  const pending = ramble.drafts.filter((d) => d.status === "pending").length;
  const capped = ramble.drafts.length >= 5 && ramble.segments.length > 5;
  return (
    <section className="ms-panel ms-review" aria-labelledby="review-title">
      <p className="label">
        {ramble.drafts.length} {ramble.drafts.length === 1 ? "draft" : "drafts"}
      </p>
      <h2 id="review-title" className="ms-review-title">
        {pending === 0 ? "Filed" : "Ready to file"}
      </h2>
      <p className="ms-quote">“{ramble.say}”</p>
      {capped && (
        <p className="ms-muted">
          I kept 5 drafts. Say the rest again after filing.
        </p>
      )}
      <ol className="ms-drafts">
        {ramble.drafts.map((d, i) => (
          <li key={i} className="ms-draft">
            <div className="label ms-draft-meta">
              <span>
                {i + 1} ·{" "}
                {d.draft.repo ? shortName(d.draft.repo) : "which repo?"} ·{" "}
                {d.draft.target.type === "new"
                  ? "new issue"
                  : `comment on #${d.draft.target.issue}`}
              </span>
              {d.status === "pending" && (
                <span className="ms-draft-actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRedo(i + 1)}
                    aria-label={`Redo draft ${i + 1}`}
                  >
                    Redo
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onDrop(i + 1)}
                    aria-label={`Drop draft ${i + 1}`}
                  >
                    Drop
                  </button>
                </span>
              )}
            </div>
            <h3 className="ms-draft-title">
              {d.url ? (
                <a href={d.url} target="_blank" rel="noreferrer">
                  {d.label ?? d.draft.title}
                </a>
              ) : (
                d.draft.title
              )}
            </h3>
            <p className="ms-muted">
              {d.draft.problem} {d.draft.wanted}
            </p>
            {d.error && <p className="ms-error">{d.error}</p>}
          </li>
        ))}
      </ol>
      {pending > 0 && (
        <div className="ms-file">
          <button
            type="button"
            className="ms-button ms-primary"
            disabled={busy}
            onClick={onFile}
          >
            File drafts
          </button>
          <p className="label">Reads them back, then waits for your yes</p>
        </div>
      )}
    </section>
  );
}
