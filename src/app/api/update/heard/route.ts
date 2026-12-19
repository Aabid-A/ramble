import { isRecord, StoreError } from "@/lib/store";
import { markHeard } from "@/lib/update";

/** A clock a little ahead of the server's is still believed. */
const CLOCK_SKEW_MS = 60_000;

/**
 * Saves the last update heard. The page sends the update's `until` when it
 * finishes playing or the owner says "that's enough"; nothing else saves it.
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const through =
    isRecord(body) && typeof body.through === "string"
      ? new Date(body.through)
      : null;
  if (
    !through ||
    Number.isNaN(through.getTime()) ||
    through.getTime() > Date.now() + CLOCK_SKEW_MS
  ) {
    return Response.json(
      { error: "Send JSON with the update's `until` as `through`." },
      { status: 400 },
    );
  }
  try {
    await markHeard(through);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof StoreError) {
      return Response.json(
        { error: error.message, kind: "store" },
        { status: 500 },
      );
    }
    throw error;
  }
}
