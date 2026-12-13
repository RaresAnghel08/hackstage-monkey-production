"use client";

import { useState } from "react";
import type { Post } from "@/server/licensing/store";

/** Planned post copy for a creative (ADR 0015). Copy is offered once the creator approved the file. */
export function CopyPost({ post, ready }: { post: Post; ready: boolean }) {
  const [copied, setCopied] = useState(false);
  // The stored caption ends with its hashtags; show them as tags and copy the whole caption.
  const captionBody = post.hashtags.reduce((c, t) => c.replace(t, ""), post.caption).trim();
  return (
    <div className="deal-post">
      {post.script && (
        <>
          <p className="deal-post-label">Presenter script</p>
          <p>{post.script}</p>
        </>
      )}
      <p className="deal-post-label">Caption</p>
      <p>{captionBody}</p>
      {post.hashtags.length > 0 && (
        <ul className="deal-post-tags" aria-label="Hashtags">
          {post.hashtags.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <p className="deal-post-label">AI disclosure</p>
      <p className="muted">{post.disclosure}</p>
      {ready ? (
        <button
          type="button"
          className="btn btn-outline"
          onClick={async () => {
            await navigator.clipboard.writeText(post.caption);
            setCopied(true);
          }}
        >
          {copied ? "Caption copied" : "Copy caption"}
        </button>
      ) : (
        <p className="muted">Post only after the creator approves this exact file.</p>
      )}
    </div>
  );
}
