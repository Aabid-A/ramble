"use client";
// The faint drift behind the main screen: a few slow dust motes in the voice
// visual's colours, the one ambient loop beside the lead. main.css places and
// moves them; this holds them still while the tab is hidden. The pause control
// stops them through tokens.css ([data-motion-paused]), and under reduced motion
// they are not shown.
import { useEffect, useRef } from "react";

/**
 * How many motes there are. main.css has one `.ms-mote:nth-child(n)` rule for
 * each, which places it and picks its colour: change both together.
 */
export const MOTES = 7;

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
      {Array.from({ length: MOTES }, (_, i) => (
        <span key={i} className="ms-mote" />
      ))}
    </div>
  );
}
