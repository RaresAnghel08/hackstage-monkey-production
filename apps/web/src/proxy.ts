import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/server/auth/cookie";

/**
 * Optimistic sign-in gate: no session cookie, no account pages.
 * Pages re-check the session in the database with requireAccount; this is not the security boundary.
 */
export function proxy(req: NextRequest) {
  if (!req.cookies.get(SESSION_COOKIE)?.value) {
    const to = new URL("/signin", req.url);
    to.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(to);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/creator/:path*", "/business/:path*", "/account", "/become-a-model"] };
