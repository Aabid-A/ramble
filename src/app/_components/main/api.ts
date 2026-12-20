// The main screen's calls to its own routes. Types are imported as types only,
// so no server module reaches the browser bundle.
import type { Command } from "@/lib/commands";
import type { LiveOff } from "@/lib/transcription";
import type { Ramble, RambleEvent } from "@/lib/rambles";
import type { ReplyAction, ReplyRequest } from "@/lib/replies";
import type { WatchedRepo } from "@/lib/repos";
import type { UpdateItem, UpdatePart } from "@/lib/update/items";

export type { LiveOff, Ramble, RambleEvent, ReplyAction };

export type Item = UpdateItem & { part: UpdatePart; sentence: string };

export type Update = {
  since: string;
  until: string;
  countLine: string;
  sentences: string[];
  short: boolean;
  items: Item[];
  unchecked: string[];
};

export type Repo = Pick<
  WatchedRepo,
  "fullName" | "name" | "focused" | "checkError"
> & {
  /** Muted in settings: shown dimmed in the strip so it can be watched again. */
  muted: boolean;
};

/** A failure with the words to show; `audioId` is set when the recording is kept. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly audioId?: string,
  ) {
    super(message);
  }
}

async function json<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const b = (body ?? {}) as Record<string, unknown>;
    const message =
      typeof b.message === "string"
        ? b.message
        : typeof b.error === "string"
          ? b.error
          : "Something went wrong.";
    throw new ApiError(
      message,
      typeof b.error === "string" ? b.error : undefined,
      typeof b.audioId === "string" ? b.audioId : undefined,
    );
  }
  return body as T;
}

const post = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

async function* lines(sent: Promise<Response>): AsyncGenerator<RambleEvent> {
  const response = await sent;
  if (!response.ok || !response.body) await json(response);
  const reader = response.body!.pipeThrough(new TextDecoderStream());
  let rest = "";
  for await (const chunk of reader as unknown as AsyncIterable<string>) {
    rest += chunk;
    const parts = rest.split("\n");
    rest = parts.pop() ?? "";
    for (const line of parts) {
      if (line.trim()) yield JSON.parse(line) as RambleEvent;
    }
  }
}

export const api = {
  repos: async () =>
    (await json<{ repos: Repo[] }>(await fetch("/api/repos?refresh=1"))).repos,

  /** The strip's click: the same settings command as the spoken one; returns the strip. */
  setRepo: async (action: "watch" | "mute" | "focus", fullName: string) =>
    (
      await json<{ repos: Repo[] }>(
        await post("/api/repos", { action, repo: fullName }),
      )
    ).repos,

  update: async () => json<Update>(await fetch("/api/update")),

  heard: async (through: string) => {
    await post("/api/update/heard", { through });
  },

  pendingRamble: async () =>
    (
      await json<{ ramble: Ramble | null }>(
        await fetch("/api/rambles", { cache: "no-store" }),
      )
    ).ramble,

  /** Streams the ramble's stages, one event per line, as each finishes. */
  ramble: (audio: Blob, signal: AbortSignal) =>
    lines(fetch("/api/rambles", { method: "POST", body: audio, signal })),

  /** Saves a word edited in the stage panel and streams the stages again from cleaning. */
  rerun: (
    edit: {
      audioId: string;
      transcription: string;
      heard: string;
      meant: string;
    },
    signal: AbortSignal,
  ) =>
    lines(
      fetch("/api/rambles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rerun: edit }),
        signal,
      }),
    ),

  answerRamble: async (text: string) =>
    json<{ say: string; ramble: Ramble | null }>(
      await post("/api/rambles", { text }),
    ),

  /** The microphone the owner chose, by label; null when Ramble picks. */
  micChoice: async (): Promise<string | null> => {
    const body = await json<unknown>(await fetch("/api/mic"));
    const choice =
      typeof body === "object" && body !== null && "choice" in body
        ? body.choice
        : null;
    return typeof choice === "string" ? choice : null;
  },

  chooseMic: async (choice: string | null): Promise<void> => {
    const res = await fetch("/api/mic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ choice }),
    });
    if (!res.ok) await json<unknown>(res); // throws an ApiError with the words to show
  },

  /** `expect` lists the words a short answer is expected to be made of. */
  transcribe: async (audio: Blob, expect: string[] = []) =>
    json<{ audioId: string; text: string }>(
      await fetch(
        expect.length > 0
          ? `/api/transcribe?expect=${encodeURIComponent(expect.join(","))}`
          : "/api/transcribe",
        { method: "POST", body: audio },
      ),
    ),

  /** Live text: the audio so far, transcribed by the small model; nothing is kept. */
  live: async (audio: Blob) =>
    (
      await json<{ text: string }>(
        await fetch("/api/transcribe?live=1", { method: "POST", body: audio }),
      )
    ).text,

  /** Why live text is off; null when it can run. */
  liveOff: async () =>
    (await json<{ off: LiveOff | null }>(await fetch("/api/transcribe?live=1")))
      .off,

  discardAudio: async (id: string) => {
    await fetch(`/api/transcribe?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  command: async (text: string, items: Item[], current: number | null) =>
    json<{ command: Command | ParsedOther; index?: number; say?: string }>(
      await post("/api/commands", {
        text,
        items: items.map((i) => ({ fullName: i.fullName })),
        current,
      }),
    ),

  prepareReply: async (request: ReplyRequest, item: Item) =>
    json<
      | { ok: true; action: ReplyAction; say: string }
      | { ok: false; say: string }
    >(await post("/api/replies", { step: "prepare", request, item })),

  confirmReply: async (action: ReplyAction) =>
    json<{ say: string }>(
      await post("/api/replies", { step: "confirm", action }),
    ),

  tellMore: async (item: Item) =>
    json<{ say: string }>(await post("/api/replies", { step: "more", item })),
};

type ParsedOther =
  | { kind: "ramble"; text: string; forced: boolean }
  | { kind: "unrecognised"; say: string };
