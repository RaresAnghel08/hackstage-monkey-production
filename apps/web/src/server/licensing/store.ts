import { sql } from "drizzle-orm";
import { getDb, type Db } from "../db/client";
import { loadBrand, loadCreator } from "../accounts/service";
import { getSessionUser } from "../accounts/session";
import { CONSENT_VERSION } from "../accounts/onboarding";

export type Listing = {
  id: string;
  name: string;
  channel: string;
  territory: string;
  fee: number;
  portrait: string;
  fingerprint: string;
};
export type Terms = {
  company: string;
  advertiser: string;
  cui: string;
  website: string | null;
  industry: string | null;
  title: string;
  product: string;
  scene: string;
  format: string;
  provider: string;
  agreement: string;
  channel: string;
  territory: string;
  fee: number;
  creator: string;
  fingerprint: string;
  simulated: boolean;
};
export type Campaign = {
  id: string;
  terms: Terms;
  active: boolean;
  status: string;
  reason: string | null;
  created_at: string;
  decided_at: string | null;
  suspended_at: string | null;
  listing_id: string;
  workspace_id: string;
};
/** Planned social post for a creative (ADR 0015): copy the brand posts with the approved file. */
export type Post = {
  caption: string;
  hashtags: string[];
  disclosure: string;
  script: string | null;
};
export type Creative = {
  id: string;
  kind: string;
  prompt: string;
  platform: string | null;
  post: Post | null;
  status: string;
  reason: string | null;
  fingerprint: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export async function actor() {
  const user = await getSessionUser();
  if (!user) return null;
  if (user.accountType === "creator") {
    const { profile, state } = await loadCreator(getDb(), user.id, user.emailVerified);
    return { user, profile, publish: state.milestones.publish, creator: true as const };
  }
  const { workspace, member, state } = await loadBrand(getDb(), user.id, user.emailVerified);
  return { user, workspace, member, ...state.milestones, creator: false as const };
}
export type Actor = NonNullable<Awaited<ReturnType<typeof actor>>>;
export type Executor = Pick<Db, "execute">;
const eligible = sql`l.active and p.verification_status='passed' and p.adult_confirmed_at is not null
  and (select consent_version=${CONSENT_VERSION} and owns_likeness and permission_to_submit
       from accounts.creator_consent where creator_id=p.id order by granted_at desc limit 1) is true`;
export async function listings(id?: string, db: Executor = getDb(), lock = false) {
  return db.execute<Listing>(sql`select l.id,l.name,l.channel,l.territory,l.fee,l.portrait,l.fingerprint
    from marketplace.listing l join accounts.creator_profile p on p.id=l.creator_id
    where ${eligible} ${id ? sql`and l.id=${id}` : sql``} order by l.created_at desc ${lock ? sql`for update of l` : sql``}`);
}
export async function campaigns(a: Actor, id?: string, db: Executor = getDb(), lock = false) {
  return db.execute<Campaign>(sql`select c.*, (${eligible}) as active from licensing.campaign c
    join marketplace.listing l on l.id=c.listing_id join accounts.creator_profile p on p.id=l.creator_id
    where ${a.creator ? sql`l.creator_id=${a.profile.id}` : sql`c.workspace_id=${a.workspace.id}`}
    ${id ? sql`and c.id=${id}` : sql``} order by c.created_at desc ${lock ? sql`for update of l,c` : sql``}`);
}
export function matches(a: Actor, c: Campaign) {
  return (
    !a.creator &&
    a.commercial &&
    a.workspace.name === c.terms.company &&
    a.workspace.cui === c.terms.cui &&
    a.workspace.endClient === c.terms.advertiser
  );
}
export async function gallery(c: Campaign) {
  return getDb().execute<Creative>(sql`select id,kind,prompt,platform,post,status,reason,fingerprint,created_at,reviewed_at
    from licensing.creative where campaign_id=${c.id} order by created_at desc`);
}
