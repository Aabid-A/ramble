import { gatherUpdate } from "@/lib/update";

import { errorResponse } from "../error-response";

/** The update: its items in three parts and the sentences to speak. */
export async function GET(): Promise<Response> {
  try {
    return Response.json(await gatherUpdate());
  } catch (error) {
    return errorResponse(error);
  }
}
