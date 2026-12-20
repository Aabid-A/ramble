// The small pieces around the voice visual: repo strip, stats line, stage
// panel, the update list and the drafts under review.
import type { Item, Ramble, Repo, Update } from "./api";

const shortName = (repo: string) => repo.split("/").pop() ?? repo;

/** Siblings arriving together are staggered; from the sixth on they arrive at once. */
const MAX_STAGGER = 6;

/** The stagger slot of the n-th sibling to arrive, as main.css's .ms-arrive reads it. */
const staggerSlot = (n: number) => Math.min(n, MAX_STAGGER);

/** Others shown by name after the focused repos; the rest are a count. */
const OTHERS_SHOWN = 4;

export function RepoStrip({
  repos,
  onToggle,
}: {
  repos: Repo[] | null;
  onToggle: (action: "watch" | "mute" | "focus", repo: Repo) => void;
}) {
  if (!repos) return <p className="label ms-strip">Watching …</p>;
  const muted = repos.filter((r) => r.muted);
  const watched = repos.filter((r) => !r.muted);
  const focused = watched.filter((r) => r.focused);
  const others = watched.filter((r) => !r.focused);
  const shown = others.slice(0, OTHERS_SHOWN);
  const name = (r: Repo) => (
    <li key={r.fullName} className="ms-repo-row">
      <button
        type="button"
        className={
          r.checkError
            ? "ms-repo ms-repo-failed ms-repo-toggle"
            : "ms-repo ms-repo-toggle"
        }
        aria-pressed={!r.muted}
        title={r.checkError ?? r.fullName}
        onClick={() => onToggle(r.muted ? "watch" : "mute", r)}
      >
        {r.checkError ?? r.name}
      </button>
      {!r.muted && (
        <button
          type="button"
          className="ms-repo-focus"
          aria-pressed={r.focused}
          aria-label={`Focus on ${r.name}`}
          onClick={() => onToggle("focus", r)}
        >
          focus
        </button>
      )}
    </li>
  );
  return (
    <div className="label ms-strip" aria-label="Watched repos">
      <span>Watching {watched.length}</span>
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
      {muted.length > 0 && (
        <ul className="ms-strip-group ms-muted-group" aria-label="Muted">
          <li aria-hidden="true">Muted</li>
          {muted.map(name)}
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
                  className="ms-item ms-arrive"
                  data-order={staggerSlot(update.items.indexOf(item))}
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
  const keys = draftKeys(ramble);
  return (
    <section className="ms-panel ms-review" aria-labelledby="review-title">
      <p className="label ms-arrive">
        {ramble.drafts.length} {ramble.drafts.length === 1 ? "draft" : "drafts"}
      </p>
      <h2
        id="review-title"
        key={pending === 0 ? "filed" : "ready"}
        className="ms-review-title ms-arrive"
      >
        {pending === 0 ? "Filed" : "Ready to file"}
      </h2>
      <p
        key={ramble.say}
        className="ms-quote ms-arrive"
        data-order={staggerSlot(1)}
      >
        “{ramble.say}”
      </p>
      {capped && (
        <p className="ms-muted">
          I kept 5 drafts. Say the rest again after filing.
        </p>
      )}
      <ol className="ms-drafts">
        {ramble.drafts.map((d, i) => (
          <li
            key={keys[i]}
            className="ms-draft ms-arrive"
            data-order={staggerSlot(i + 2)}
          >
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
        <div
          className="ms-file ms-arrive"
          data-order={staggerSlot(ramble.drafts.length + 2)}
        >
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

/**
 * A key per draft from what it says, so a redone draft arrives again and the
 * rest keep their place when one is dropped. Twins are told apart by count.
 */
function draftKeys(ramble: Ramble): string[] {
  const seen = new Map<string, number>();
  return ramble.drafts.map((d) => {
    const base = `${d.draft.repo ?? ""}|${d.draft.target.type === "new" ? "new" : d.draft.target.issue}|${d.draft.title}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base}#${n}`;
  });
}
