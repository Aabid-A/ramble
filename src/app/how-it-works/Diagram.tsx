"use client";
// Draws a Mermaid diagram in the page's own colours, read from the design tokens.
import { useEffect, useRef, useState } from "react";

let counter = 0;

export function Diagram({ source }: { source: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        const css = getComputedStyle(document.documentElement);
        const v = (name: string) => css.getPropertyValue(name).trim();
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: {
            darkMode: true,
            background: v("--bg"),
            fontFamily: v("--font-mono") || "monospace",
            fontSize: "14px",
            primaryColor: v("--surface-raised"),
            primaryTextColor: v("--ink"),
            primaryBorderColor: v("--ink-muted"),
            lineColor: v("--ink-muted"),
            secondaryColor: v("--surface"),
            tertiaryColor: v("--surface"),
            edgeLabelBackground: v("--bg"),
          },
        });
        const { svg } = await mermaid.render(`diagram-${++counter}`, source);
        if (cancelled || !ref.current) return;
        ref.current.innerHTML = svg;
        const drawn = ref.current.querySelector("svg");
        if (drawn) {
          // natural size: a wide diagram scrolls in its box instead of shrinking to nothing
          drawn.style.width = drawn.style.maxWidth;
          drawn.style.maxWidth = "none";
        }
        drawn?.setAttribute("role", "img");
        drawn?.setAttribute("aria-label", "Diagram of this stage");
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source]);

  return failed ? (
    <pre className="hw-source" aria-label="Diagram source">
      {source}
    </pre>
  ) : (
    <div
      ref={ref}
      className="hw-diagram"
      tabIndex={0}
      role="group"
      aria-label="Diagram of this stage, scrollable"
      data-testid="diagram"
    />
  );
}
