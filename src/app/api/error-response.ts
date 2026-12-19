import { GhError } from "@/lib/repos";
import { StoreError } from "@/lib/store";

/**
 * A failure the owner can act on, as JSON with its plain message: `gh`
 * missing, signed out or unreachable (503), or a file in ~/.ramble/ to fix
 * (500). Anything else is rethrown.
 */
export function errorResponse(error: unknown): Response {
  if (error instanceof GhError) {
    return Response.json(
      { error: error.message, kind: error.kind },
      { status: 503 },
    );
  }
  if (error instanceof StoreError) {
    return Response.json(
      { error: error.message, kind: "store" },
      { status: 500 },
    );
  }
  throw error;
}
