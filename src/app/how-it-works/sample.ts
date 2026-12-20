// The built-in sample ramble, shown labelled "Sample" when there is no last ramble
// or history is off. It is the worked example in docs/learn/repo-matching.md.
import type { RambleRecord } from "@/lib/history/types";

const text =
  "So herdr, I keep losing which pane has the lead agent. And airmouse, the scroll should have momentum like a trackpad.";
const segments = [
  "So herdr, I keep losing which pane has the lead agent.",
  "And airmouse, the scroll should have momentum like a trackpad.",
];

export const sampleRamble: RambleRecord = {
  id: "sample",
  at: "2026-01-01T09:00:00.000Z",
  audio: null,
  transcription: { text, ms: 0 },
  stages: [
    { stage: "cleaning", output: text, ms: 0 },
    { stage: "splitting", output: segments, ms: 0 },
    {
      stage: "repo-matching",
      ms: 0,
      output: [
        {
          segment: 0,
          repo: null,
          status: "close",
          top: [
            {
              repo: "me/herdr-config",
              score: 0.33,
              evidence: [
                {
                  kind: "name" as const,
                  heard: "herdr",
                  matched: "herdr",
                  weight: 0.33,
                },
              ],
            },
            {
              repo: "me/herdr-sandbox",
              score: 0.33,
              evidence: [
                {
                  kind: "name" as const,
                  heard: "herdr",
                  matched: "herdr",
                  weight: 0.33,
                },
              ],
            },
            { repo: "me/code-factory", score: 0, evidence: [] },
          ],
        },
        {
          segment: 1,
          repo: "me/airmouse",
          status: "clear",
          top: [
            {
              repo: "me/airmouse",
              score: 0.97,
              evidence: [
                {
                  kind: "name",
                  heard: "airmouse",
                  matched: "airmouse",
                  weight: 0.95,
                },
                {
                  kind: "seed",
                  heard: "scroll",
                  matched: "scroll",
                  weight: 0.35,
                },
              ],
            },
            { repo: "me/herdr-config", score: 0, evidence: [] },
            { repo: "me/code-factory", score: 0, evidence: [] },
          ],
        },
      ],
    },
    {
      stage: "issue-matching",
      ms: 0,
      output: [
        { segment: 0, issue: null },
        { segment: 1, issue: null },
      ],
    },
  ],
  drafting: null,
  drafts: [
    {
      title: "Show which pane has the lead agent",
      pickedRepo: null,
      repo: null,
      repoChanged: false,
      redos: 0,
      segments: 1,
      status: "pending",
    },
    {
      title: "Give scroll momentum like a trackpad",
      pickedRepo: "me/airmouse",
      repo: "me/airmouse",
      repoChanged: false,
      redos: 0,
      segments: 1,
      status: "pending",
    },
  ],
  corrections: 0,
  catchUpMs: null,
};
