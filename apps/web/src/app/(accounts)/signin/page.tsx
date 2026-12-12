import Link from "next/link";
import { AccountFlow, Bar } from "../ui";
import { AuthForm } from "../forms";

export default async function Signin({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <>
      <Bar signedIn={false} />
      <AccountFlow
        title="Sign in"
        description={next === "/become-a-model" ? "Sign in to your creator account to become a model." : "Welcome back to Statueto."}
      >
        {error === "link" ? <p className="error" role="alert">That link has expired or was already used. Sign in, or sign up again.</p> : null}
        <AuthForm mode="signin" next={next} />
        <p className="muted acct-flow-footer">New here? <Link href="/start">Create an account</Link></p>
      </AccountFlow>
    </>
  );
}
