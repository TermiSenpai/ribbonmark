import { useEffect, useState } from "react";

/** Room that the browser would still give to the app. Null if it does not say it. */
export async function freeSpace(): Promise<number | null> {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota === undefined ? null : Math.max(0, quota - (usage ?? 0));
  } catch {
    return null;
  }
}

/** It is looked at again when what is kept changes. */
export function useFreeSpace(kept: number) {
  const [free, setFree] = useState<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `kept` is what makes it change.
  useEffect(() => {
    let isHere = true;
    void freeSpace().then((space) => isHere && setFree(space));
    return () => {
      isHere = false;
    };
  }, [kept]);
  return free;
}

/** Asks the browser not to delete by itself what is downloaded. Installing the app is what convinces it most. */
export async function keepForGood() {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // It may still keep it: every start checks that all of it is there.
  }
}
