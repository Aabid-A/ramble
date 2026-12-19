// The real model call: the Anthropic SDK, the only place it is used.
import Anthropic from "@anthropic-ai/sdk";

import type { ModelCall } from "./haiku";

export const callAnthropic: ModelCall = async (request, key) => {
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 30_000 });
  const response = await client.messages.create({
    model: request.model,
    max_tokens: request.maxTokens,
    system: request.system,
    messages: [{ role: "user", content: request.prompt }],
    output_config: {
      effort: request.effort,
      ...(request.schema && {
        format: {
          type: "json_schema",
          schema: request.schema as Record<string, unknown>,
        },
      }),
    },
  });
  if (
    response.stop_reason === "refusal" ||
    response.stop_reason === "max_tokens"
  ) {
    throw new Error(`stopped: ${response.stop_reason}`);
  }
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  return {
    text,
    tokens: {
      input: response.usage.input_tokens,
      output: response.usage.output_tokens,
    },
  };
};
