import { IconButton, Notice, SwitchRow } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { adminQueries } from "../admin-queries.ts";
import { api, queryClient } from "../api.ts";
import { copyText } from "../copy-text.ts";
import styles from "./home-network.module.css";
import type { useAttempt } from "./use-attempt.ts";

/** Lets the devices of the house in, and says where they find the app. */
export function HomeNetwork({ attempt, isBusy }: Pick<ReturnType<typeof useAttempt>, "attempt" | "isBusy">) {
  const { t } = useTranslation();
  const { data: network } = useQuery(adminQueries.network);
  const [copied, setCopied] = useState<string>();
  if (!network) return null;
  if (network.fixed) return <Notice>{t("devices.fixed")}</Notice>;
  return (
    <>
      <SwitchRow
        divided
        label={t("devices.allow")}
        text={t("devices.allowText")}
        checked={network.open}
        onChange={(open) => {
          if (isBusy) return;
          void attempt(async () =>
            queryClient.setQueryData(adminQueries.network.queryKey, await api.admin.openNetwork(open)),
          );
        }}
      />
      {network.open && (
        <>
          {network.addresses.length === 0 ? (
            <p>{t("devices.none")}</p>
          ) : (
            <div className={styles.address}>
              <p>{t("devices.address")}</p>
              {network.addresses.map((address) => (
                <span key={address}>
                  <strong>{address}</strong>
                  <IconButton
                    label={t("devices.copy")}
                    onClick={() =>
                      void copyText(address).then((isDone) => setCopied(isDone ? address : undefined))
                    }
                  >
                    {copied === address ? (
                      <Check size="1.25rem" aria-hidden />
                    ) : (
                      <Copy size="1.25rem" aria-hidden />
                    )}
                  </IconButton>
                </span>
              ))}
              <p>{t("devices.sameNetwork")}</p>
            </div>
          )}
          <Notice tone="warning">{t("devices.notice")}</Notice>
        </>
      )}
    </>
  );
}
