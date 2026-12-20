"use client";
// The main screen's lead: the live voice visual. A button, so a click, Enter or Space
// starts and stops a ramble; inside it the rendered still holds the place from first
// paint, and the WebGL ring fades in over it once it has drawn a frame.
import { useEffect, useRef } from "react";

import { ease, formFor, type VisualState } from "./forms";
import { Hologram } from "./Hologram";
import type { Holo } from "./hologram-beats";
import { readLevel } from "./level";
import { mountScene } from "./lifecycle";
import { PauseMotion } from "./PauseMotion";
import type { VoiceScene } from "./scene";
import "./voice-visual.css";

export type { VisualState };

export function VoiceVisual({
  state,
  onToggle,
  hologram = null,
}: {
  state: VisualState;
  onToggle: () => void;
  /** The stage hologram on show while a ramble's stages run; null keeps the ring whole. */
  hologram?: Holo | null;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const scene = useRef<VoiceScene | null>(null);
  const invalidate = useRef<() => void>(() => {});
  const stateRef = useRef(state);
  const segments =
    hologram && !hologram.settling ? Math.max(1, hologram.segments.length) : 0;
  const splitRef = useRef(segments);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let alive = true; // a build that finishes after unmount must not take the ref
    const mounted = mountScene(el, async (canvas) => {
      const { build } = await import("./scene"); // the scene loads only when it starts
      const built = await build(canvas);
      built.setState(stateRef.current);
      built.setSplit(splitRef.current);
      if (alive) scene.current = built;
      return built;
    });
    invalidate.current = mounted.invalidate;
    // the gaze camera: the ring turns slightly toward the pointer anywhere on the page;
    // over the visual, a mouse or pen also stirs the particles (a finger never does)
    const onPointer = (e: PointerEvent) => {
      const s = scene.current;
      if (!s) return;
      s.look(
        (e.clientX / innerWidth) * 2 - 1,
        (e.clientY / innerHeight) * 2 - 1,
      );
      const box = el.getBoundingClientRect();
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      const over = x >= 0 && y >= 0 && x <= box.width && y <= box.height;
      const paused =
        document.documentElement.hasAttribute("data-motion-paused");
      if (over && e.pointerType !== "touch" && !paused) s.stir(x, y);
      else s.calm();
      mounted.invalidate();
    };
    // a pointer that leaves the window sends no move outside the visual, so heal here too
    const onLeave = () => {
      scene.current?.calm();
      mounted.invalidate();
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      alive = false;
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      mounted.destroy();
      scene.current = null;
      invalidate.current = () => {};
    };
  }, []);

  useEffect(() => {
    stateRef.current = state;
    scene.current?.setState(state);
    invalidate.current();
  }, [state]);

  // Without the live ring (reduced motion, no WebGL) the still stays put, but its
  // brightness follows the voice through --vv-glow, so "I hear you" survives.
  useEffect(() => {
    const el = host.current;
    if (!el || (state !== "listening" && state !== "speaking")) return;
    let form = formFor(state, 0);
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      if (!el.hasAttribute("data-scene-ready")) {
        form = ease(form, formFor(state, readLevel()), dt);
        el.style.setProperty("--vv-glow", form.glow.toFixed(3));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.style.removeProperty("--vv-glow");
    };
  }, [state]);

  useEffect(() => {
    splitRef.current = segments;
    scene.current?.setSplit(segments);
    invalidate.current();
  }, [segments]);

  return (
    <div className="vv-wrap" data-hologram={hologram !== null}>
      <button
        type="button"
        className="vv"
        aria-label="Voice visual: start or stop a ramble"
        aria-pressed={state === "listening"}
        data-state={state}
        onClick={onToggle}
      >
        <span ref={host} className="vv-host" data-motion="lead">
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed still, sized by CSS */}
          <img
            src="/voice-visual/still.webp"
            srcSet="/voice-visual/still-520.webp 520w, /voice-visual/still.webp 1040w"
            sizes="(min-width: 560px) 520px, 100vw"
            alt=""
            width={520}
            height={383}
          />
        </span>
      </button>
      {hologram && <Hologram holo={hologram} />}
      <PauseMotion />
    </div>
  );
}
