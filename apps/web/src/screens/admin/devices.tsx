import { useTranslation } from "react-i18next";
import { HomeNetwork } from "../../account/home-network.tsx";
import { useAttempt } from "../../account/use-attempt.ts";
import { AdminFrame } from "./frame.tsx";

export function DevicesPage() {
  const { t } = useTranslation();
  const { problem, ...attempts } = useAttempt();
  return (
    <AdminFrame page="devices" text={t("devices.text")} problem={problem}>
      <HomeNetwork {...attempts} />
    </AdminFrame>
  );
}
