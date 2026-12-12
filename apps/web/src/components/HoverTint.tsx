"use client";

import { useEffect } from "react";

// Every hover on a button picks a new pastel from this series (design-rules.md 2.2, the 200 fills).
// The CSS in globals.css reads it as --hover-bg. Text stays black on all six.
const HOVER_COLORS = [
  "var(--blush-200)",
  "var(--apricot-200)",
  "var(--butter-200)",
  "var(--sage-200)",
  "var(--mist-200)",
  "var(--lavender-200)",
] as const;

const BUTTON_SELECTOR = ".btn, .icon-btn, .photo-btn, .prompt-submit";

/** Pick a colour from the series, never the one the button showed last time. */
export function pickHoverColor(previous: string | undefined, random: () => number = Math.random): string {
  const options = HOVER_COLORS.filter((color) => color !== previous);
  return options[Math.floor(random() * options.length)] ?? HOVER_COLORS[0];
}

export function HoverTint() {
  useEffect(() => {
    function onPointerOver(event: PointerEvent) {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>(BUTTON_SELECTOR) : null;
      if (!target) return;
      // Ignore moves between children of the same button.
      if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
      const previous = target.style.getPropertyValue("--hover-bg") || undefined;
      target.style.setProperty("--hover-bg", pickHoverColor(previous));
    }

    document.addEventListener("pointerover", onPointerOver);
    return () => document.removeEventListener("pointerover", onPointerOver);
  }, []);

  return null;
}
