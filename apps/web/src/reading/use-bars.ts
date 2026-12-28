import { useCallback, useState } from "react";

const DEVICE_KEY = "reader-bars-hidden";

function read() {
  try {
    return localStorage.getItem(DEVICE_KEY) !== "true";
  } catch {
    return true;
  }
}

/**
 * The bars show and hide with a tap, and with nothing else: scrolling only scrolls. The next chapter opens
 * as this one was left.
 */
export function useBars() {
  const [visible, setVisible] = useState(read);
  const toggle = useCallback(() => {
    setVisible(!visible);
    try {
      localStorage.setItem(DEVICE_KEY, String(visible));
    } catch {
      // It lasts until the page is closed.
    }
  }, [visible]);
  return { visible, toggle };
}
