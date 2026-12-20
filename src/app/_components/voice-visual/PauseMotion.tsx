"use client";
// The pause control (WCAG 2.2.2): sets data-motion-paused on <html>, which stops the
// voice visual's frames and every CSS animation (tokens.css).
import { useState } from "react";

export function PauseMotion({ className }: { className?: string }) {
  const [paused, setPaused] = useState(false);
  return (
    <button
      type="button"
      className={`label vv-pause ${className ?? ""}`}
      data-motion-toggle
      aria-pressed={paused}
      onClick={() => {
        const next =
          document.documentElement.toggleAttribute("data-motion-paused");
        setPaused(next);
      }}
    >
      Pause motion
    </button>
  );
}
