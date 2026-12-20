import { isRecord, store } from "@/lib/store";

import { errorResponse } from "../error-response";

/** The microphone the owner chose, by label; null when Ramble picks. */
export async function GET(): Promise<Response> {
  try {
    const { micChoice } = await store.readSettings();
    return Response.json({ choice: micChoice });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Saves the choice in settings.json. `{ "choice": null }` goes back to automatic. */
export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  if (
    !isRecord(body) ||
    !(body.choice === null || typeof body.choice === "string")
  ) {
    return Response.json(
      { error: "Send JSON with `choice` as a microphone name or null." },
      { status: 400 },
    );
  }
  const choice = body.choice === "" ? null : body.choice;
  try {
    await store.updateSettings((s) =>
      s.micChoice === choice ? s : { ...s, micChoice: choice },
    );
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
