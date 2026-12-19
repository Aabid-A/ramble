import { GhError, listWatchedRepos } from "@/lib/repos";
import { store } from "@/lib/store";

export async function GET(): Promise<Response> {
  try {
    const repos = await listWatchedRepos(await store.readSettings());
    return Response.json({
      repos: repos.map(({ name, description, factory, seedWords }) => ({
        name,
        description,
        factory,
        seedWords,
      })),
    });
  } catch (error) {
    if (error instanceof GhError) {
      return Response.json(
        { error: error.message, kind: error.kind },
        { status: 503 },
      );
    }
    throw error;
  }
}
