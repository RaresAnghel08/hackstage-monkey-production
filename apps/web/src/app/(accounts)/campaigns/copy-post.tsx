"use client";

import { useState } from "react";
import type { Post } from "@/server/licensing/store";

/** Planned post copy for a creative (ADR 0015). Copy is offered once the creator approved the file. */
export function CopyPost({ post, ready }: { post: Post; ready: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="deal-post">
      {post.script && (
        <p className="muted">
          <strong>Script:</strong> {post.script}
        </p>
      )}
      <p>{post.caption}</p>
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
