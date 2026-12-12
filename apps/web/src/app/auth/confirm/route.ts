import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";

/**
 * Old confirmation-email links land here. Accounts are confirmed at sign-up since ADR-0014,
 * so there is nothing to verify: continue to the account (sign-in if there is no session).
 */
export function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get("next")) ?? "/account";
  return NextResponse.redirect(new URL(next, req.url));
}
