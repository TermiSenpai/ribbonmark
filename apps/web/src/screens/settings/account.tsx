import { type DeviceSession, MIN_PASSWORD } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import { Badge, Button, IconButton, ListRows, Panel, SettingRow, TextField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { LogOut, Monitor, Smartphone, Tablet, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { signOut } from "../../account/session.ts";
import { useAttempt } from "../../account/use-attempt.ts";
import { api, queries, queryClient } from "../../api.ts";
import sections from "../sections.module.css";
import { SettingsFrame } from "./frame.tsx";
import { ReadingApps } from "./reading-apps.tsx";

const icons = { computer: Monitor, phone: Smartphone, tablet: Tablet };
const refresh = () => queryClient.invalidateQueries({ queryKey: queries.account.queryKey });

export function AccountSettings() {
  const { t, i18n } = useTranslation();
  const { data: account } = useQuery(queries.account);
  const { attempt, problem, isBusy } = useAttempt();
  const [changing, setChanging] = useState<"name" | "password" | null>(null);
  if (!account) return <SettingsFrame page="account">{null}</SettingsFrame>;

  const { passwordChangedAt, sessions } = account;
  const deviceName = ({ device }: DeviceSession) => {
    const type = t(`options.account.types.${device.type}`);
    return device.browser ? t("options.account.device", { type, browser: device.browser }) : type;
  };
  return (
    <SettingsFrame page="account">
      <div className={sections.sections}>
        <div>
          <SettingRow
            label={t("options.account.name")}
            text={t("options.account.nameText", { name: account.name })}
          >
            <Button onClick={() => setChanging("name")}>{t("options.account.change")}</Button>
          </SettingRow>
          <SettingRow
            label={t("options.account.password")}
            text={
              passwordChangedAt
                ? t("options.account.passwordChanged", {
                    when: formatTimeAgo(new Date(passwordChangedAt), i18n.language, t),
                  })
                : t("options.account.passwordText")
            }
          >
            <Button onClick={() => setChanging("password")}>{t("options.account.change")}</Button>
          </SettingRow>
        </div>
        <Panel
          title={t("options.account.sessions")}
          action={
            sessions.length > 1 && (
              <Button
                variant="ghost"
                disabled={isBusy}
                onClick={() => void attempt(() => api.closeOtherSessions().then(refresh))}
              >
                {t("options.account.closeOthers")}
              </Button>
            )
          }
        >
          <ListRows
            rows={sessions.map((session) => {
              const Icon = icons[session.device.type];
              return {
                id: session.id,
                icon: <Icon size="1.25rem" aria-hidden />,
                title: deviceName(session),
                detail: session.current
                  ? t("options.account.here")
                  : formatTimeAgo(new Date(session.lastSeenAt), i18n.language, t),
                aside: session.current ? (
                  <Badge tone="success">{t("options.account.active")}</Badge>
                ) : (
                  <IconButton
                    label={t("options.account.closeOne", { device: deviceName(session) })}
                    disabled={isBusy}
                    onClick={() => void attempt(() => api.closeSession(session.id).then(refresh))}
                  >
                    <X size="1.25rem" aria-hidden />
                  </IconButton>
                ),
              };
            })}
          />
          <p role="alert">{problem}</p>
        </Panel>
        <ReadingApps />
        <div>
          <Button onClick={() => void attempt(signOut)} disabled={isBusy}>
            <LogOut size="1.125rem" aria-hidden />
            {t("options.account.close")}
          </Button>
        </div>
      </div>
      {changing === "name" && <NameDialog name={account.name} onClose={() => setChanging(null)} />}
      {changing === "password" && <PasswordDialog name={account.name} onClose={() => setChanging(null)} />}
    </SettingsFrame>
  );
}

function NameDialog({ name: before, onClose }: { name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(before);
  return (
    <FormDialog
      title={t("options.account.nameTitle")}
      action={t("options.account.save")}
      ready={name.trim() !== ""}
      onSubmit={async () => {
        await api.rename(name.trim());
        await Promise.all([refresh(), queryClient.refetchQueries({ queryKey: queries.session.queryKey })]);
      }}
      onClose={onClose}
    >
      <TextField
        label={t("options.account.name")}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={60}
        autoFocus
        value={name}
        onChange={setName}
      />
    </FormDialog>
  );
}

function PasswordDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeated, setRepeated] = useState("");
  const isDifferent = repeated !== "" && repeated !== next;
  return (
    <FormDialog
      title={t("options.account.passwordTitle")}
      text={t("options.account.passwordDetail")}
      action={t("options.account.save")}
      ready={current !== "" && next.length >= MIN_PASSWORD && next === repeated}
      onSubmit={() => api.changePassword({ current, next }).then(refresh)}
      onClose={onClose}
    >
      {/* Password managers want to know whose it is. */}
      <input type="text" name="username" autoComplete="username" value={name} readOnly hidden />
      <TextField
        type="password"
        label={t("options.account.current")}
        autoComplete="current-password"
        maxLength={200}
        autoFocus
        value={current}
        onChange={setCurrent}
      />
      <TextField
        type="password"
        label={t("options.account.next")}
        hint={t("account.passwordHint", { count: MIN_PASSWORD })}
        autoComplete="new-password"
        maxLength={200}
        value={next}
        onChange={setNext}
      />
      <TextField
        type="password"
        label={t("account.repeat")}
        autoComplete="new-password"
        maxLength={200}
        value={repeated}
        error={isDifferent ? t("account.different") : undefined}
        onChange={setRepeated}
      />
    </FormDialog>
  );
}
