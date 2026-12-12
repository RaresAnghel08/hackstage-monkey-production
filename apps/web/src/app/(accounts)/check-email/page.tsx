import { Bar } from "../ui";

export default function CheckEmail() {
  return (
    <>
      <Bar signedIn={false} />
      <main className="acct-main">
        <h1>Check your email</h1>
        <p className="lead">We sent you a link to confirm your address. Open it to finish creating your account.</p>
        {process.env.NODE_ENV !== "production" ? (
          <p className="muted">Local development: mail is caught at <a href="http://127.0.0.1:54324">127.0.0.1:54324</a>.</p>
        ) : null}
      </main>
    </>
  );
}
