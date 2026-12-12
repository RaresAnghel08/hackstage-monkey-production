import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabase } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

/** Target of the confirmation email: trades the one-time token for a session, then continues. */
export async function GET(req: NextRequest) {
  const tokenHash = req.nextUrl.searchParams.get("token_hash");
  const type = req.nextUrl.searchParams.get("type") as EmailOtpType | null;
  const next = safeNext(req.nextUrl.searchParams.get("next")) ?? "/account";

  if (tokenHash && type) {
    const supabase = await createSupabase();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, req.url));
  }
  return NextResponse.redirect(new URL("/signin?error=link", req.url));
}
