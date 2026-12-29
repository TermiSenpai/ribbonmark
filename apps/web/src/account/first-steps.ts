import type { SessionState } from "@app/api-contract";

/** What is asked for, in order. The welcome and the end are around them. */
export const asked = ["account", "works", "devices", "backups"] as const;
const steps = ["welcome", ...asked, "ready"] as const;
export type FirstStep = (typeof steps)[number];

const FIRST_WITH_ACCOUNT = steps.indexOf("works");
const placeOf = (step: string | undefined) => (steps as readonly unknown[]).indexOf(step);

/** The one to show for what the address says. None if the first steps are not for whoever is there. */
export function stepFor(state: SessionState["state"], step: string | undefined): FirstStep | null {
  if (state === "setup") return step === "account" ? "account" : "welcome";
  const place = placeOf(step);
  return state === "signedIn" && place >= FIRST_WITH_ACCOUNT ? steps[place]! : null;
}

/** An account that is made is not made again, so nothing goes back over it. */
export function stepBefore(step: FirstStep): FirstStep | null {
  const place = placeOf(step);
  return place === 0 || place === FIRST_WITH_ACCOUNT ? null : steps[place - 1]!;
}
