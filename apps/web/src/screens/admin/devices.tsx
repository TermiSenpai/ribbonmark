import { IconButton, Notice, SwitchRow } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAttempt } from "../../account/use-attempt.ts";
import { adminQueries } from "../../admin-queries.ts";
import { api, queryClient } from "../../api.ts";
import { copyText } from "../../copy-text.ts";
import styles from "./admin.module.css";
import { AdminFrame } from "./frame.tsx";

export function DevicesPage() {
  const { t } = useTranslation();
  const { data: network } = useQuery(adminQueries.network);
  const { attempt, problem, isBusy } = useAttempt();
  const [copied, setCopied] = useState<string>();
  return (
    <AdminFrame page="devices" text={t("devices.text")} problem={problem}>
      {network?.fixed && <Notice>{t("devices.fixed")}</Notice>}
      {network && !network.fixed && (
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
      )}
      {network?.open && !network.fixed && (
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
    </AdminFrame>
  );
}
