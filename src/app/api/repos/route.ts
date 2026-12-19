import { repoCatalog, seedVocabulary } from "@/lib/repos";
import { store } from "@/lib/store";

import { errorResponse } from "../error-response";

/** `?refresh=1` re-reads GitHub; the page sends it on open. */
export async function GET(request: Request): Promise<Response> {
  try {
    if (new URL(request.url).searchParams.has("refresh")) {
      repoCatalog.refresh();
    }
    const repos = await repoCatalog.watched(await store.readSettings());
    await seedVocabulary(store, repos);
    return Response.json({ repos });
  } catch (error) {
    return errorResponse(error);
  }
}
