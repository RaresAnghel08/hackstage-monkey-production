import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Bar, FlowArt } from "../ui";

export default function Start() {
  return (
    <>
      <Bar signedIn={false} />
      <main className="acct-main acct-choose">
        <h1>Choose how you will use Statueto</h1>
        <p className="lead">Pick one. An account is either a creator or a brand, and it cannot be switched later.</p>
        <div className="acct-cards">
          <Link href="/signup/creator" className="acct-card creator">
            <FlowArt tone="creator" />
            <h2>I am a creator <Icon name="chevronRight" size={20} /></h2>
            <p className="muted">License your own face for AI ads. You set the terms and approve every use.</p>
          </Link>
          <Link href="/signup/brand" className="acct-card brand">
            <FlowArt tone="brand" />
            <h2>I work for a brand <Icon name="chevronRight" size={20} /></h2>
            <p className="muted">Find faces, request a scoped use and get approved ads with a license record.</p>
          </Link>
        </div>
        <p className="muted" style={{ marginTop: 32 }}>Already have an account? <Link href="/signin">Sign in</Link></p>
      </main>
    </>
  );
}
