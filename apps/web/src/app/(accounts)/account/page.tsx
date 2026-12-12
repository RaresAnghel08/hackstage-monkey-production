import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/server/accounts/session";

/** Landing spot after sign-in and sign-up. Home shows the setup checklist; nothing is forced first (ADR-0010). */
export default async function Account() {
  const u = await getSessionUser();
  if (!u) redirect("/signin");
  redirect(homeFor(u.accountType));
}
