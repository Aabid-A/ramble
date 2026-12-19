import { GhError } from "@/lib/repos";
import { StoreError } from "@/lib/store";
import { gatherUpdate } from "@/lib/update";

/** The update: its items in three parts and the sentences to speak. */
export async function GET(): Promise<Response> {
  try {
    return Response.json(await gatherUpdate());
  } catch (error) {
    if (error instanceof GhError || error instanceof StoreError) {
      const kind = error instanceof GhError ? error.kind : "store";
      return Response.json(
        { error: error.message, kind },
        { status: error instanceof GhError ? 503 : 500 },
      );
    }
    throw error;
  }
}
