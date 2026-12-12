"use client";
import { useState } from "react";
import { change } from "@/server/licensing/actions";
import { channels, territories } from "@policy";
import { Options, Agree } from "../../campaigns/controls";
import { ActionForm } from "../../forms";

export function Publish({ front, fictionalOnly }: { front: string; fictionalOnly: boolean }) {
  const [working, setWorking] = useState(false);
  return (
    <details className="deal-publish">
      <summary>Publish a listing</summary>
      <p>
        Only your display name and front portrait appear publicly. The other angles and 3D file stay private. Each
        campaign needs your permission.
      </p>
      <ActionForm
        submit="Publish portrait"
        disabled={working}
        action={async (_, data) => {
          setWorking(true);
          try {
            const image = new Image();
            image.src = front;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 440;
            const ctx = canvas.getContext("2d")!;
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, 440, 440);
            ctx.drawImage(image, 0, 0, 440, 440);
            const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
            if (!blob) return { error: "Could not create the portrait." };
            data.set("portrait", blob, "portrait.png");
            data.set("op", "publish");
            return await change(null, data);
          } finally {
            setWorking(false);
          }
        }}
      >
        <label>
          Fee per campaign (€)
          <input name="fee" type="number" min="0" max="100000" required />
        </label>
        <Options name="channel" label="Placement" values={channels} />
        <Options name="territory" label="Territory" values={territories} />
        {fictionalOnly && (
          <label className="check">
            <input type="checkbox" name="fictional" required />
            This is a fictional adult character.
          </label>
        )}
        <Agree>I authorize public display of this portrait and receipt of 30-day campaign inquiries.</Agree>
      </ActionForm>
    </details>
  );
}
