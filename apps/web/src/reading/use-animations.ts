import { useCallback, useState } from "react";

const DEVICE_KEY = "reader-animations-paused";

function read() {
  try {
    return localStorage.getItem(DEVICE_KEY) === "true";
  } catch {
    return false;
  }
}

/** Whether every animation is still. It is kept on this device, like the size of the letters. */
export function useAnimationsPaused() {
  const [paused, setPaused] = useState(read);
  const change = useCallback((value: boolean) => {
    setPaused(value);
    try {
      localStorage.setItem(DEVICE_KEY, String(value));
    } catch {
      // It lasts until the page is closed.
    }
  }, []);
  return [paused, change] as const;
}
