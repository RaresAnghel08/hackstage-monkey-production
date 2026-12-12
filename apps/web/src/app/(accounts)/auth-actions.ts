"use server";

import { redirect } from "next/navigation";
import { createSupabase } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import type { FormState } from "./actions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const GENERIC = "Something did not match. Check your details and try again.";

export async function signUpAction(_: FormState, f: FormData): Promise<FormState> {
  const type = str(f, "type");
  if (type !== "creator" && type !== "brand") return { error: "Choose creator or brand." };
  const password = String(f.get("password") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters for your password." };

  const supabase = await createSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: str(f, "email"),
    password,
    // Read once by a database trigger that validates it and stores it in our own table (ADR-0008).
    options: { data: { account_type: type } },
  });
  if (error) {
    return { error: error.code === "weak_password" ? "That password is too easy to guess. Try a longer one." : "We could not create that account. Check the email and try again." };
  }
  if (data.session) redirect("/account");
  redirect("/check-email");
}

export async function signInAction(_: FormState, f: FormData): Promise<FormState> {
  const supabase = await createSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email: str(f, "email"), password: String(f.get("password") ?? "") });
  if (error) return { error: error.code === "email_not_confirmed" ? "Confirm your email first. We sent you a link when you signed up." : GENERIC };
  redirect(safeNext(str(f, "next")) ?? "/account");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabase();
  await supabase.auth.signOut();
  redirect("/signin");
}
