import { notFound } from "next/navigation";
import Link from "next/link";
import { AccountFlow, Bar } from "../../ui";
import { AuthForm } from "../../forms";

export default async function Signup({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  if (type !== "creator" && type !== "brand") notFound();
  return (
    <>
      <Bar signedIn={false} />
      <AccountFlow
        tone={type}
        title={type === "creator" ? "Create your creator account" : "Create your brand account"}
        description={<>We will email you a link to confirm your address.</>}
      >
        <AuthForm mode="signup" type={type} />
        <p className="muted acct-flow-footer">Have an account? <Link href="/signin">Sign in</Link></p>
      </AccountFlow>
    </>
  );
}
