import { ApiError } from "@app/api-contract";
import { Button, EmptyState } from "@app/ui";
import { CircleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

export const problemCode = (error: unknown) => (error instanceof ApiError ? error.code : "server.unexpected");

export function Problem({ code, onRetry }: { code: ApiError["code"]; onRetry?: () => void }) {
  const { t } = useTranslation();
  const text =
    code === "network"
      ? t("error.network")
      : code === "notFound"
        ? t("error.notFound")
        : t("error.unexpected");
  return (
    <EmptyState
      icon={<CircleAlert size="2.5rem" aria-hidden />}
      title={t("error.title")}
      text={text}
      action={onRetry && <Button onClick={onRetry}>{t("error.retry")}</Button>}
    />
  );
}
