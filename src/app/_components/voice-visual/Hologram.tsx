// The stage hologram's words, laid over the broken ring: the transcription as
// tokens, removed words falling away, the segments round the ring with their lit
// key words and top-three score bars, the issue a segment snapped to, then the
// draft cards. Decorative: the stage panel says the same in text, so it is hidden
// from assistive tech, and reduced motion never shows it.
import type { CSSProperties } from "react";

import { litWords, type Holo, type HoloSegment } from "./hologram-beats";

const short = (repo: string) => repo.split("/").pop() ?? repo;

/** Where segment `i` of `n` sits round the ring, as a share of the hologram's box. */
function anchor(i: number, n: number): CSSProperties {
  const a = -Math.PI / 2 + (i + 0.5) * ((2 * Math.PI) / Math.max(n, 1));
  return {
    "--x": `${50 + 34 * Math.cos(a)}%`,
    "--y": `${50 + 30 * Math.sin(a)}%`,
  } as CSSProperties;
}

function Segment({ s, i }: { s: HoloSegment; i: number }) {
  const lit = litWords(s.text, s.lit);
  return (
    <>
      <p className="label holo-seg-head">
        Segment {i + 1}
        {s.issue && <span className="holo-issue"> → {s.issue}</span>}
      </p>
      <p className="holo-seg-text">
        {s.text.split(/\s+/).map((w, k) => (
          <span key={k} className="holo-word" data-lit={lit[k]}>
            {w}{" "}
          </span>
        ))}
      </p>
      {s.scored && (
        <ol className="holo-bars">
          {s.top.map((t, k) => (
            <li key={t.repo} data-lead={k === 0 && s.repo !== null}>
              <span className="label">{short(t.repo)}</span>
              <span className="holo-bar">
                <span style={{ transform: `scaleX(${t.score})` }} />
              </span>
              <span className="label">{t.score.toFixed(2)}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function Hologram({ holo }: { holo: Holo }) {
  const n = holo.segments.length;
  const cards = holo.cards.length > 0;
  const issueOf = (segments: number[]) =>
    segments.map((k) => holo.segments[k]?.issue).find(Boolean);
  return (
    <div
      className="holo"
      aria-hidden="true"
      data-step={holo.step}
      data-settling={holo.settling}
    >
      {n === 0 && (
        <p className="holo-tokens">
          {holo.words.map((w, i) => (
            <span
              key={i}
              className="holo-token"
              data-gone={w.gone}
              data-fixed={w.meant !== null}
            >
              {w.meant ?? w.text}
            </span>
          ))}
        </p>
      )}
      {holo.segments.map((s, i) => (
        <section
          key={i}
          className="holo-seg"
          data-moved={cards}
          style={anchor(i, n)}
        >
          <Segment s={s} i={i} />
        </section>
      ))}
      {cards && (
        <ol className="holo-cards">
          {holo.cards.map((c, i) => (
            <li
              key={i}
              className="holo-card"
              style={anchor(c.segments[0] ?? i, n)}
            >
              <p className="label">
                {c.repo ? short(c.repo) : "Unsure"}
                {issueOf(c.segments) && ` · ${issueOf(c.segments)}`}
              </p>
              <p className="holo-card-title">{c.title}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="holo-stage">
        <span className="label">
          Stage {holo.step} of 7
          {n > 0 && ` · ${n} segment${n === 1 ? "" : "s"}`}
        </span>
        <span className="holo-stage-name">{holo.label}</span>
      </p>
    </div>
  );
}
