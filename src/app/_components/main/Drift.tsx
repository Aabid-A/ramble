"use client";
// The faint drift behind the main screen: a few slow dust particles in the voice
// visual's colours, the one ambient loop beside the lead. CSS moves them (main.css);
// this places them and holds them still while the tab is hidden. Under reduced
// motion they are not shown, and the pause control stops them with the visual.
import { useEffect, useRef, type CSSProperties } from "react";

/**
 * Where each mote sits (% of the screen), how far one pass carries it (vw, vh),
 * its size (× --space-1), its pass length (× --duration-drift), where in the
 * pass it starts, and whether it glows orange like the visual or warm white.
 * Kept to the edges and corners, away from the voice visual in the centre.
 */
const MOTES = [
  { x: 7, y: 18, dx: 3, dy: -5, size: 0.75, pass: 1, start: 0.1, warm: true },
  {
    x: 16,
    y: 74,
    dx: 4,
    dy: -3,
    size: 0.5,
    pass: 1.3,
    start: 0.6,
    warm: false,
  },
  {
    x: 28,
    y: 9,
    dx: -2,
    dy: 4,
    size: 0.5,
    pass: 1.15,
    start: 0.35,
    warm: false,
  },
  {
    x: 70,
    y: 86,
    dx: -3,
    dy: -4,
    size: 0.75,
    pass: 1.4,
    start: 0.8,
    warm: true,
  },
  {
    x: 84,
    y: 24,
    dx: -4,
    dy: 3,
    size: 0.5,
    pass: 1.05,
    start: 0.25,
    warm: false,
  },
  { x: 93, y: 62, dx: -2, dy: -5, size: 1, pass: 1.25, start: 0.5, warm: true },
  {
    x: 48,
    y: 94,
    dx: 3,
    dy: -3,
    size: 0.5,
    pass: 1.5,
    start: 0.9,
    warm: false,
  },
] as const;

export function Drift() {
  const layer = useRef<HTMLDivElement>(null);

  // A hidden tab draws nothing, and the motes don't travel while it is away.
  useEffect(() => {
    const hold = () =>
      layer.current?.toggleAttribute("data-held", document.hidden);
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => document.removeEventListener("visibilitychange", hold);
  }, []);

  return (
    <div
      ref={layer}
      className="ms-drift"
      data-motion="ambient"
      aria-hidden="true"
    >
      {MOTES.map((m, i) => (
        <span
          key={i}
          className={m.warm ? "ms-mote ms-mote-warm" : "ms-mote"}
          style={
            {
              left: `${m.x}%`,
              top: `${m.y}%`,
              "--mote-to": `${m.dx}vw ${m.dy}vh`,
              "--mote-size": m.size,
              "--mote-pass": m.pass,
              "--mote-start": m.start,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
