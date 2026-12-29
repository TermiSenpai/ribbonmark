import { EntryPage } from "@app/ui";
import type { ReactNode } from "react";
import { APP_NAME } from "../app-config.ts";
import { LanguageChoice } from "./language-choice.tsx";
import storm from "./storm.webp";

export function Entry(props: { title: string; text?: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <EntryPage
      appName={APP_NAME}
      logo={<img src="/favicon.svg" alt="" />}
      art={storm}
      choice={<LanguageChoice />}
      {...props}
    />
  );
}
