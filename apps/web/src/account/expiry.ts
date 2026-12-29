import { useSyncExternalStore } from "react";

let hasExpired = false;
const listeners = new Set<() => void>();

/**
 * The session can end with the app open: it was closed from another device, or it got too old. What is on the
 * screen stays there until whoever was using it comes in again.
 */
export const expiry = {
  set(value: boolean) {
    if (value === hasExpired) return;
    hasExpired = value;
    for (const listener of listeners) listener();
  },
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useExpiry = () => useSyncExternalStore(subscribe, () => hasExpired);
