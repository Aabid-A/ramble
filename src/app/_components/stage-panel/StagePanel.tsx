"use client";
// The stage panel: every stage of the last ramble with its input, output, token
// count and time. Under reduced motion it is the only place the stages show, so it
// says everything the hologram does. A word in the transcription can be edited:
// the correction is saved and the stages run again from cleaning.
import Link from "next/link";
import { useState } from "react";

import type { LiveOff } from "@/lib/transcription";

import { MicChoice } from "./MicChoice";
import { PANEL_KEY } from "./panel-state";
import { STAGES, type StagesState } from "./stages";
import "./stage-panel.css";

const time = (ms: number | null) =>
  ms === null
    ? "—"
    : ms >= 1000
      ? `${(ms / 1000).toFixed(1)} s`
      : `${Math.round(ms)} ms`;

function WordEditor({
  text,
  disabled,
  onEdit,
}: {
  text: string;
  disabled: boolean;
  onEdit: (heard: string, meant: string) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const words = text.split(/\s+/).filter(Boolean);
  const heard =
    editing === null ? "" : words[editing].replace(/[^\p{L}\p{N}'-]/gu, "");
  return (
    <div className="sp-words">
      <p className="sp-text">
        {words.map((w, i) => (
          <button
            key={i}
            type="button"
            className="sp-word"
            aria-label={`Edit “${w}”`}
            aria-pressed={editing === i}
            disabled={disabled}
            onClick={() => setEditing(editing === i ? null : i)}
          >
            {w}
          </button>
        ))}
      </p>
      {editing !== null && (
        <form
          className="sp-edit"
          onSubmit={(e) => {
            e.preventDefault();
            const meant = String(
              new FormData(e.currentTarget).get("meant") ?? "",
            ).trim();
            setEditing(null);
            if (meant && meant !== heard) onEdit(heard, meant);
          }}
        >
          <label className="label" htmlFor="sp-meant">
            “{heard}” should be
          </label>
          <input
            id="sp-meant"
            name="meant"
            defaultValue={heard}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setEditing(null);
              }
            }}
          />
          <button type="submit" className="ms-button">
            Re-run from cleaning
          </button>
        </form>
      )}
    </div>
  );
}

export function StagePanel({
  open,
  onToggle,
  stages,
  current,
  busy,
  onEditWord,
  liveOff,
}: {
  open: boolean;
  onToggle: () => void;
  stages: StagesState;
  /** The stage running now, named for the toggle. */
  current: string | null;
  busy: boolean;
  onEditWord: (heard: string, meant: string) => void;
  /** Why live text is off; null while it works. */
  liveOff: LiveOff | null;
}) {
  const { views } = stages;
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
          <MicChoice busy={busy} />
          {liveOff && (
            <p className="ms-muted sp-live-off">
              {liveOff.message}
              {liveOff.command && (
                <>
                  {" "}
                  <code>{liveOff.command}</code>
                </>
              )}
            </p>
          )}
          {views.length === 0 ? (
            <p className="ms-muted">
              Your first ramble&apos;s stages show up here.
            </p>
          ) : (
            <ol className="sp-list" aria-live="polite">
              {STAGES.map((name) => {
                const view = views.find((v) => v.name === name);
                return (
                  <li key={name} className="sp-stage" data-done={!!view}>
                    <h3 className="label sp-head">
                      <span>{name}</span>
                      <span className="sp-meta">
                        {view
                          ? `${view.tokens.toLocaleString("en")} tokens · ${time(view.ms)}`
                          : "—"}
                      </span>
                    </h3>
                    {view && (
                      <Link
                        className="label sp-learn"
                        href={`/how-it-works/${name.replace(" ", "-")}`}
                        onClick={() =>
                          sessionStorage.setItem(PANEL_KEY, "open")
                        }
                      >
                        How it works
                      </Link>
                    )}
                    {view && (
                      <dl className="sp-io">
                        <dt className="label">In</dt>
                        <dd className="sp-text">{view.input || "—"}</dd>
                        <dt className="label">Out</dt>
                        <dd>
                          {name === "transcription" && stages.audioId ? (
                            <WordEditor
                              text={view.output}
                              disabled={busy}
                              onEdit={onEditWord}
                            />
                          ) : (
                            <p className="sp-text">{view.output || "—"}</p>
                          )}
                        </dd>
                        {view.corrections.map((c) => (
                          <dd key={c.heard} className="sp-fixed">
                            Corrected from your vocabulary: {c.heard} →{" "}
                            {c.meant}
                          </dd>
                        ))}
                      </dl>
                    )}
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
