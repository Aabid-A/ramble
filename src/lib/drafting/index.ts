import { store } from "@/lib/store";

import { callAnthropic } from "./anthropic";
import { createHaikuDrafter } from "./haiku";

export * from "./types";
export { createHaikuDrafter, model } from "./haiku";
export type { ModelCall, ModelReply, ModelRequest } from "./haiku";

/** The drafter the app uses: Haiku, with the key from the store. */
export const drafter = createHaikuDrafter({
  call: callAnthropic,
  readKey: () => store.readAnthropicKey(),
});
