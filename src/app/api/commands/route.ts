import { parseCommand, resolveTarget } from "@/lib/commands";
import { repoCatalog } from "@/lib/repos";
import { isRecord, parseRepoRef, store } from "@/lib/store";

import { errorResponse } from "../error-response";

/** Far above any update; the page sends its items back. */
const MAX_ITEMS = 500;

/**
 * Reads what the owner said while the update played or a read-back waited:
 * POST {text, items: [{fullName}], current} returns the parsed command and,
 * for one aimed at an item, that item's index in `items`. Nothing is written.
 */
export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  if (
    !isRecord(body) ||
    typeof body.text !== "string" ||
    !Array.isArray(body.items)
  ) {
    return Response.json({ error: "Send {text, items}." }, { status: 400 });
  }
  if (body.items.length > MAX_ITEMS) {
    return Response.json(
      { error: `Send at most ${MAX_ITEMS} items.` },
      { status: 400 },
    );
  }
  try {
    const [settings, vocabulary] = await Promise.all([
      store.readSettings(),
      store.readVocabulary(),
    ]);
    const watched = await repoCatalog.watched(settings);
    const command = parseCommand(body.text, {
      repos: watched.map((r) => ({ owner: r.owner, name: r.name })),
      nicknames: vocabulary.nicknames,
      duringUpdate: true,
    });
    if (!("target" in command)) return Response.json({ command });

    const items = (body.items as unknown[]).map((item) => ({
      repo: (isRecord(item) && typeof item.fullName === "string"
        ? parseRepoRef(item.fullName)
        : null) ?? { owner: null, name: "" },
    }));
    const current =
      Number.isInteger(body.current) &&
      (body.current as number) >= 0 &&
      (body.current as number) < items.length
        ? (body.current as number)
        : null;
    const found = resolveTarget(command.target, items, current);
    return Response.json(
      found.ok ? { command, index: found.index } : { command, say: found.say },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
