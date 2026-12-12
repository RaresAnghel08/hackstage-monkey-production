"use client";

import { startTransition, useActionState } from "react";
import { Icon } from "@/components/Icon";
import type { FormState } from "./actions";
import { signInAction, signOutAction, signUpAction } from "./auth-actions";

export function ActionForm({ action, submit, children, disabled, secondary }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  submit: string;
  children?: React.ReactNode;
  disabled?: boolean;
  /** Rendered next to the submit button, for example a "Do this later" link. */
  secondary?: React.ReactNode;
}) {
  const [state, run, pending] = useActionState(action, null);
  return (
    // onSubmit instead of the action prop: React 19 resets the form after an action, which wipes what the user typed when a step fails.
    <form onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => run(data)); }}>
      {children}
      {state && "error" in state ? <p className="error" role="alert">{state.error}</p> : null}
      {state && "saved" in state && !pending ? <p className="saved" role="status"><Icon name="check" size={16} /> Saved</p> : null}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={pending || disabled}>{pending ? "Saving…" : submit}</button>
        {secondary}
      </div>
    </form>
  );
}

export function SignOut() {
  return (
    <form action={signOutAction}>
      <button className="btn secondary" type="submit">Sign out</button>
    </form>
  );
}

export function AuthForm({ mode, type, next }: { mode: "signin" | "signup"; type?: "creator" | "brand"; next?: string | null }) {
  return (
    <ActionForm action={mode === "signup" ? signUpAction : signInAction} submit={mode === "signup" ? "Create account" : "Sign in"}>
      {type ? <input type="hidden" name="type" value={type} /> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" required autoComplete="email" />
      <label htmlFor="password">Password</label>
      <input id="password" name="password" type="password" required minLength={mode === "signup" ? 10 : undefined} autoComplete={mode === "signup" ? "new-password" : "current-password"} />
      {mode === "signup" ? <p className="muted">At least 10 characters.</p> : null}
    </ActionForm>
  );
}
