// The main screen's calls to its own routes. Types are imported as types only,
// so no server module reaches the browser bundle.
import type { Command } from "@/lib/commands";
import type { Ramble, RambleEvent } from "@/lib/rambles";
import type { ReplyAction, ReplyRequest } from "@/lib/replies";
import type { WatchedRepo } from "@/lib/repos";
import type { UpdateItem, UpdatePart } from "@/lib/update/items";

export type { Ramble, RambleEvent, ReplyAction };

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
>;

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

export const api = {
  repos: async () =>
    (await json<{ repos: Repo[] }>(await fetch("/api/repos?refresh=1"))).repos,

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
  async *ramble(audio: Blob, signal: AbortSignal): AsyncGenerator<RambleEvent> {
    const response = await fetch("/api/rambles", {
      method: "POST",
      body: audio,
      signal,
    });
    if (!response.ok || !response.body) await json(response);
    const reader = response.body!.pipeThrough(new TextDecoderStream());
    let rest = "";
    for await (const chunk of reader as unknown as AsyncIterable<string>) {
      rest += chunk;
      const lines = rest.split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim()) yield JSON.parse(line) as RambleEvent;
      }
    }
  },

  answerRamble: async (text: string) =>
    json<{ say: string; ramble: Ramble | null }>(
      await post("/api/rambles", { text }),
    ),

  transcribe: async (audio: Blob) =>
    json<{ audioId: string; text: string }>(
      await fetch("/api/transcribe", { method: "POST", body: audio }),
    ),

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
