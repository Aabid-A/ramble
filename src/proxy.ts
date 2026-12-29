import { NextResponse } from "next/server";

import { refusal } from "@/lib/request-guard";

// Next.js runs this before every route the matcher covers, new ones included.
export const config = { matcher: "/api/:path*" };

export function proxy(request: Request): NextResponse {
  const error = refusal(request);
  return error === null
    ? NextResponse.next()
    : NextResponse.json({ error }, { status: 403 });
}
