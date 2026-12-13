import { actor, campaigns, gallery } from "@/server/licensing/store";
import { canDraft } from "@policy";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const party = await actor();
  const campaign = party && (await campaigns(party, id))[0];
  if (!campaign) return new Response(null, { status: 404 });
  const files = await gallery(campaign);
  return Response.json(
    {
      record: "campaign-agreement/v1",
      recordedAt: new Date().toISOString(),
      ...campaign,
      currentlyActive: canDraft(campaign),
      files: files.map(({ id, kind, platform, status, fingerprint, created_at, reviewed_at, reason }) => ({
        id,
        kind,
        platform,
        status,
        fingerprint,
        created_at,
        reviewed_at,
        reason,
      })),
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="agreement-' + campaign.id + '.json"',
      },
    },
  );
}
