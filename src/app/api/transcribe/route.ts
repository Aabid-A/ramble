import { store } from "@/lib/store";
import { createTranscriber } from "@/lib/transcription";

import { handleTranscribe } from "./handler";

const transcriber = createTranscriber();

export function POST(request: Request) {
  return handleTranscribe(request, transcriber, () => store.readVocabulary());
}

export function GET(request: Request) {
  return handleTranscribe(request, transcriber, () => store.readVocabulary());
}

export function DELETE(request: Request) {
  return handleTranscribe(request, transcriber, () => store.readVocabulary());
}
