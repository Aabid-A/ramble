import { createSaySpeech } from "@/lib/speech/say";

import { handleSpeech } from "./handler";

// The system voice for now. Once settings exist, pass their voice here.
const speech = createSaySpeech();

// POST {"sentence": "..."} returns WAV audio for that one sentence.
export function POST(request: Request) {
  return handleSpeech(request, speech);
}
