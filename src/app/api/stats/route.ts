import { history } from "@/lib/history";

import { errorResponse } from "../error-response";

/** The five goal numbers over the last 30 days, for the stats line. */
export async function GET(): Promise<Response> {
  try {
    return Response.json(await history.stats(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
