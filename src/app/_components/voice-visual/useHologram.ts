"use client";
// The stage hologram for the main screen. Under reduced motion it shows nothing;
// the stage panel carries the same results.
import { useEffect, useState } from "react";

import type { RambleEvent } from "@/lib/rambles";

import type { Holo } from "./hologram-beats";
import { createPlayer } from "./player";

export function useHologram() {
  const [holo, setHolo] = useState<Holo | null>(null);
  const [player] = useState(() => createPlayer(setHolo));
  useEffect(() => () => player.reset(), [player]);
  return {
    holo,
    push(event: RambleEvent) {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      player.push(event);
    },
    reset: player.reset,
  };
}
