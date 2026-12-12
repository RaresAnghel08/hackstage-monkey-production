"use client";

import { useCallback, useSyncExternalStore } from "react";

// Demo persistence for onboarding (autosave: close the app on step 2, come back to step 2).
// Real accounts belong to the marketplace module; this only keeps a draft on the device.

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Returns the raw saved string, or null on the server and before anything is saved. */
export function useSavedRaw(key: string): string | null {
  const getSnapshot = useCallback(() => window.localStorage.getItem(key), [key]);
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

/** True once the component runs in the browser, so saved drafts are read before the form mounts. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function readSaved<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

export function writeSaved(key: string, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value));
  for (const l of listeners) l();
}

export function clearSaved(key: string) {
  window.localStorage.removeItem(key);
  for (const l of listeners) l();
}
