import { history } from "@/lib/history";
import { store } from "@/lib/store";

import { errorResponse } from "../../error-response";

/** The last ramble's record, for the stage panel and How it works; `{ ramble: null }` when there is none, and whether history is on. */
export async function GET(): Promise<Response> {
  try {
    return Response.json(
      {
        ramble: await history.last(),
        historyOn: (await store.readSettings()).historyOn,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
