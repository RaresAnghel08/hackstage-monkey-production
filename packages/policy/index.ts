export const channels = ["Organic social", "Paid social", "Brand website"] as const;
export const territories = ["Romania", "European Union", "Worldwide"] as const;
export const products = ["Clothing", "Footwear", "Eyewear", "Home accessories"] as const;
export const scenes = ["Soft daylight studio", "Neutral editorial backdrop", "Outdoor city portrait"] as const;
export const formats = ["image", "video", "both"] as const;

export const agreement =
  "Campaign agreement v1 · Non-exclusive, 30 days from acceptance. Private drafts only until the creator approves each exact file. Only the named advertiser, product, territory and placement are covered. No training, sublicensing, edits, political or sexual uses, testimonials or implied endorsements. Both parties can inspect drafts. Suspension stops use immediately, including previously approved files. A new agreement is required to resume. Fees are per campaign and settled separately. No payment is collected here.";

export function canPublish(eligible: boolean, explicit: boolean) {
  return eligible && explicit;
}
export function canRequest(active: boolean, eligible: boolean) {
  return active && eligible;
}
export function canDraft(c: { active: boolean; status: string; decided_at: string | null }, now = Date.now()) {
  return c.active && c.status === "accepted" && !!c.decided_at && Date.parse(c.decided_at) + 30 * 86400000 > now;
}
export function canView(c: Parameters<typeof canDraft>[0], owner: boolean, commercial: boolean) {
  return owner || (commercial && canDraft(c));
}
