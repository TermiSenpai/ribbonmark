import type { Account } from "@app/api-contract";
import { useQuery } from "@tanstack/react-query";
import { api, forgetAccount, queries, sendPending } from "../api.ts";
import { canAdminister, canEdit } from "./entrance.ts";

/** Whoever is using the app, for the pages where there is always somebody. */
export function useAccount(): Account & { canEdit: boolean; canAdminister: boolean } {
  const { data } = useQuery(queries.session);
  const account = data?.state === "signedIn" ? data.account : { id: "", name: "", role: "child" as const };
  return { ...account, canEdit: canEdit(account.role), canAdminister: canAdminister(account.role) };
}

/** The app starts again, so that nothing of another person is left in it. */
export const startAt = (place: string) => window.location.assign(place);

export async function signOut() {
  await sendPending().catch(() => {});
  await api.signOut();
  await forgetAccount();
  startAt("/login");
}
