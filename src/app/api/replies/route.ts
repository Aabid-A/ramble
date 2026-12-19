import {
  isReplyAction,
  prepareReply,
  runReply,
  tellMore,
  type ReplyRequest,
} from "@/lib/replies";
import { isRecord } from "@/lib/store";
import type { UpdateItem } from "@/lib/update/items";

import { errorResponse } from "../error-response";

const bad = () => Response.json({ error: "Bad request." }, { status: 400 });

/**
 * Three steps, one per `step`: "prepare" returns the read-back, "confirm" runs
 * the action after the owner's yes, "more" speaks a summary. Cancelling is
 * simply never calling "confirm".
 */
export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body)) return bad();
  try {
    if (
      body.step === "prepare" &&
      isRecord(body.item) &&
      isRecord(body.request)
    ) {
      return Response.json(
        await prepareReply(
          body.request as ReplyRequest,
          body.item as UpdateItem,
        ),
      );
    }
    if (body.step === "confirm" && isReplyAction(body.action)) {
      return Response.json(await runReply(body.action));
    }
    if (body.step === "more" && isRecord(body.item)) {
      return Response.json(await tellMore(body.item as UpdateItem, undefined));
    }
    return bad();
  } catch (error) {
    return errorResponse(error);
  }
}
