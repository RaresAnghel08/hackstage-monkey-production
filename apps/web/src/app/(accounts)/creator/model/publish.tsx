"use client";
import { useState } from "react";
import { change } from "@/server/licensing/actions";
import { channels, territories } from "@policy";
import { Options, Agree } from "../../campaigns/controls";
import { ActionForm } from "../../forms";

export function Publish({ front, avatar, fictionalOnly }: { front: string; avatar: string | null; fictionalOnly: boolean }) {
  const [working, setWorking] = useState(false);
  const [source, setSource] = useState<"photo" | "avatar">("photo");
  const listingImage = source === "avatar" && avatar ? avatar : front;
  return (
    <details className="deal-publish">
      <summary>Publish a listing</summary>
      <p>
        Only your display name and the listing image appear publicly. The other angles and 3D file stay private. Each
        campaign needs your permission, and brands generate from the listing image.
      </p>
      <ActionForm
        submit="Publish portrait"
        disabled={working}
        action={async (_, data) => {
          setWorking(true);
          try {
            const picture = new Image();
            picture.src = listingImage;
            await picture.decode();
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 440;
            const ctx = canvas.getContext("2d")!;
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, 440, 440);
            ctx.drawImage(picture, 0, 0, 440, 440);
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
        {avatar && (
          <fieldset className="publish-source">
            <legend>Listing image</legend>
            <label className="check">
              <input type="radio" name="source" value="photo" checked={source === "photo"} onChange={() => setSource("photo")} />
              Front photo
            </label>
            <label className="check">
              <input type="radio" name="source" value="avatar" checked={source === "avatar"} onChange={() => setSource("avatar")} />
              Saved avatar look (3D portrait render)
            </label>
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the image that will be published */}
            <img src={listingImage} alt="Listing image preview" width={120} height={120} />
          </fieldset>
        )}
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
