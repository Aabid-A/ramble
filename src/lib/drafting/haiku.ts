// The Haiku implementation of `Drafter`: one request per ramble, structured
// JSON output. The model sits behind `ModelCall` so tests pass a fake and read
// the exact request. See docs/learn/drafting.md.
import { ParseError, parseDrafts } from "./parse";
import {
  draftPrompt,
  draftSchema,
  explainPrompt,
  explainSystem,
  redoPrompt,
  system,
} from "./prompt";
import {
  messages,
  type DraftResult,
  type DraftSegment,
  type Drafter,
  type DraftingErrorCode,
  type RepoInfo,
  type Tokens,
} from "./types";

export const model = "claude-haiku-5-5";

export type ModelRequest = {
  model: typeof model;
  system: string;
  prompt: string;
  /** A JSON schema the reply must match; absent for plain text. */
  schema?: object;
  effort: "low";
  maxTokens: number;
};

export type ModelReply = { text: string; tokens: Tokens };

/** Sends one request; throws when the call fails. */
export type ModelCall = (
  request: ModelRequest,
  key: string,
) => Promise<ModelReply>;

export function createHaikuDrafter(options: {
  call: ModelCall;
  readKey: () => Promise<string | null>;
}): Drafter {
  const { call, readKey } = options;

  async function send(
    request: Omit<ModelRequest, "model" | "effort">,
  ): Promise<
    { ok: true; reply: ModelReply } | { ok: false; code: DraftingErrorCode }
  > {
    const key = await readKey().catch(() => null);
    if (!key) return { ok: false, code: "no-key" };
    try {
      return {
        ok: true,
        reply: await call({ ...request, model, effort: "low" }, key),
      };
    } catch {
      return { ok: false, code: "failed" };
    }
  }

  async function drafts(
    segments: DraftSegment[],
    repos: RepoInfo[],
    prompt: string,
  ): Promise<DraftResult> {
    const sent = await send({
      system,
      prompt,
      schema: draftSchema,
      maxTokens: 2000,
    });
    if (!sent.ok) {
      return {
        ok: false,
        code: sent.code,
        message: messages[sent.code],
        segments,
      };
    }
    try {
      return {
        ok: true,
        drafts: parseDrafts(sent.reply.text, segments, repos),
        tokens: sent.reply.tokens,
      };
    } catch (error) {
      if (!(error instanceof ParseError)) throw error;
      return { ok: false, code: "failed", message: messages.failed, segments };
    }
  }

  return {
    draft: (segments, repos) =>
      drafts(segments, repos, draftPrompt(segments, repos)),
    async redo(segments, repos, previous, words) {
      const result = await drafts(
        segments,
        repos,
        redoPrompt(segments, repos, previous, words),
      );
      // A redo replaces one draft.
      return result.ok
        ? { ...result, drafts: result.drafts.slice(0, 1) }
        : result;
    },
    async explain(item) {
      const sent = await send({
        system: explainSystem,
        prompt: explainPrompt(item),
        maxTokens: 400,
      });
      if (!sent.ok) {
        return { ok: false, code: sent.code, message: messages[sent.code] };
      }
      return {
        ok: true,
        text: sent.reply.text.trim(),
        tokens: sent.reply.tokens,
      };
    },
  };
}
