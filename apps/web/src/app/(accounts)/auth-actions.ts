"use server";

import { redirect } from "next/navigation";
import { signIn, signOut, signUp } from "@/server/auth/service";
import { safeNext } from "@/lib/safe-next";
import type { FormState } from "./actions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const GENERIC = "Something did not match. Check your details and try again.";

export async function signUpAction(_: FormState, f: FormData): Promise<FormState> {
  const type = str(f, "type");
  if (type !== "creator" && type !== "brand") return { error: "Choose creator or brand." };
  const password = String(f.get("password") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters for your password." };
  if (password.length > 200) return { error: "Use at most 200 characters for your password." };

  const result = await signUp(str(f, "email"), password, type);
  // Same message whether the email is malformed or already registered: errors do not reveal accounts.
  if (!result.ok) return { error: "We could not create that account. Check the email and try again." };
  redirect("/account");
}

export async function signInAction(_: FormState, f: FormData): Promise<FormState> {
  const ok = await signIn(str(f, "email"), String(f.get("password") ?? ""));
  if (!ok) return { error: GENERIC };
  redirect(safeNext(str(f, "next")) ?? "/account");
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/signin");
}
