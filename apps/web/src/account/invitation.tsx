import { ButtonLink } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { api, queries } from "../api.ts";
import { Problem, problemCode } from "../screens/problem.tsx";
import { Entry } from "./entry.tsx";
import { NewAccountForm } from "./new-account.tsx";
import { startAt } from "./session.ts";

/** Where the link of an invitation leads: a new account, or another password for one there is. */
export function InvitationScreen({ token }: { token: string }) {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery(queries.invitation(token));
  if (error) {
    if (problemCode(error) !== "notFound")
      return <Problem code={problemCode(error)} onRetry={() => void refetch()} />;
    return (
      <Entry title={t("account.usedInvitation")} text={t("account.usedInvitationText")}>
        <ButtonLink link={<Link to="/login" />}>{t("account.toLogin")}</ButtonLink>
      </Entry>
    );
  }
  if (!data) return null;
  const { person } = data;
  return (
    <Entry
      title={person === null ? t("account.invited") : t("account.newPassword")}
      text={person === null ? t("account.invitedText") : t("account.newPasswordText")}
      help={person === null ? t("account.invitedHelp") : undefined}
    >
      <NewAccountForm
        person={person}
        action={person === null ? t("account.create") : t("account.savePassword")}
        onSubmit={async ({ name, password }) => {
          await api.acceptInvitation(token, { password, ...(person === null && { name }) });
          startAt("/");
        }}
      />
    </Entry>
  );
}
