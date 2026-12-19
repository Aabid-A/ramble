import { GhError, repoCatalog, seedVocabulary } from "@/lib/repos";
import { store, StoreError } from "@/lib/store";

/** `?refresh=1` re-reads GitHub; the page sends it on open. */
export async function GET(request: Request): Promise<Response> {
  try {
    if (new URL(request.url).searchParams.has("refresh")) {
      repoCatalog.refresh();
    }
    const repos = await repoCatalog.watched(await store.readSettings());
    await seedVocabulary(store, repos);
    return Response.json({
      repos: repos.map(
        ({ name, description, factory, focused, seedWords, checkError }) => ({
          name,
          description,
          factory,
          focused,
          seedWords,
          checkError,
        }),
      ),
    });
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
