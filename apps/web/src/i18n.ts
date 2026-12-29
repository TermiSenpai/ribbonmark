import { ApiError, type Warning } from "@app/api-contract";
import { createI18n } from "@app/i18n";
import type { TFunction } from "i18next";
import { initReactI18next } from "react-i18next";

export const i18n = createI18n(initReactI18next);

/** Codes that arrive from the server are not known when the app is compiled. */
const translateCode = (t: TFunction, key: string, values?: Record<string, string>) =>
  (t as unknown as (key: string, values?: Record<string, string>) => string)(key, values);

export const warningText = (t: TFunction, { code, detail = "", file }: Warning) =>
  `${file ? `${file}: ` : ""}${translateCode(t, `warning.${code}`, { detail })}`;

/** Why the server did not do what was asked. */
export const refusalText = (t: TFunction, error: unknown) =>
  codeText(t, error instanceof ApiError ? error.code : "server.unexpected");

export function codeText(t: TFunction, code: string): string {
  const text = translateCode(t, `refusal.${code}`);
  return text === `refusal.${code}` ? t("refusal.other") : text;
}

/** One of the things that the server writes down. */
export const eventCodeText = (t: TFunction, code: string, values: Record<string, string>) =>
  translateCode(t, `log.event.${code}`, values);

export const kindText = (t: TFunction, kind: string) => translateCode(t, `kind.${kind}`);
export const statusText = (t: TFunction, status: string) => translateCode(t, `status.${status}`);
