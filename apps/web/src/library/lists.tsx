import type { List, WorkSummary } from "@app/api-contract";
import type { TFunction } from "i18next";
import { Flame, Hourglass, Pause } from "lucide-react";
import type { ReactNode } from "react";
import { type BuiltInList, builtInLists } from "../connectors/catalogue.ts";
import { minutesOf } from "../connectors/speed.ts";

export const builtInOf = (id: BuiltInList, works: readonly WorkSummary[]) => {
  const now = new Date();
  return works.filter((work) => builtInLists[id](work, now));
};

const icons: Record<BuiltInList, ReactNode> = {
  almost: <Flame size="1.25rem" aria-hidden />,
  short: <Hourglass size="1.25rem" aria-hidden />,
  stalled: <Pause size="1.25rem" aria-hidden />,
};
export const builtInRow = (id: BuiltInList, t: TFunction) => ({
  icon: icons[id],
  title: t(`lists.${id}`),
  detail: t(`lists.${id}Text`),
});

export const totalMinutes = (works: readonly WorkSummary[]) =>
  works.reduce((sum, work) => sum + minutesOf(work), 0);

export const isManual = (list: List) => list.rules === null;
