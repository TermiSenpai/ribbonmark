import type { NewReadingApp, ReadingApp } from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import { Button, Dialog, IconButton, ListRows, Notice, Panel, SettingRow, TextField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Copy, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { useAccount } from "../../account/session.ts";
import { adminQueries } from "../../admin-queries.ts";
import { api, queries, queryClient } from "../../api.ts";
import { isOnlyHere } from "../../connectors/admin.ts";
import { opdsAddress } from "../../connectors/catalogs.ts";
import { copyText } from "../../copy-text.ts";
import sections from "../sections.module.css";

const refresh = () => queryClient.invalidateQueries({ queryKey: queries.readingApps.queryKey });

/** The other programs that read the library of whoever is here, each one with its key. */
export function ReadingApps() {
  const { t, i18n } = useTranslation();
  const { data: apps = [] } = useQuery(queries.readingApps);
  const [isCreating, setCreating] = useState(false);
  const [created, setCreated] = useState<NewReadingApp | null>(null);
  const [removing, setRemoving] = useState<ReadingApp | null>(null);
  return (
    <Panel title={t("options.account.apps.title")}>
      <SettingRow label={t("options.account.apps.label")} text={t("options.account.apps.text")}>
        <Button onClick={() => setCreating(true)}>{t("options.account.apps.create")}</Button>
      </SettingRow>
      {apps.length > 0 && (
        <ListRows
          rows={apps.map((app) => ({
            id: app.id,
            icon: <BookOpen size="1.25rem" aria-hidden />,
            title: app.name,
            detail: app.lastUsedAt
              ? t("options.account.apps.used", {
                  when: formatTimeAgo(new Date(app.lastUsedAt), i18n.language, t),
                })
              : t("options.account.apps.unused"),
            aside: (
              <IconButton
                label={t("options.account.apps.remove", { name: app.name })}
                onClick={() => setRemoving(app)}
              >
                <X size="1.25rem" aria-hidden />
              </IconButton>
            ),
          }))}
        />
      )}
      {isCreating && <CreateDialog onCreated={setCreated} onClose={() => setCreating(false)} />}
      {created && <KeyDialog app={created} onClose={() => setCreated(null)} />}
      {removing && (
        <FormDialog
          danger
          title={t("options.account.apps.removeTitle", { name: removing.name })}
          text={t("options.account.apps.removeText")}
          action={t("extensions.remove")}
          onSubmit={() => api.removeReadingApp(removing.id).then(refresh)}
          onClose={() => setRemoving(null)}
        />
      )}
    </Panel>
  );
}

function CreateDialog({
  onCreated,
  onClose,
}: {
  onCreated: (app: NewReadingApp) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  return (
    <FormDialog
      title={t("options.account.apps.createTitle")}
      text={t("options.account.apps.createText")}
      action={t("options.account.apps.create")}
      ready={name.trim() !== ""}
      onSubmit={async () => {
        onCreated(await api.addReadingApp(name.trim()));
        await refresh();
      }}
      onClose={onClose}
    >
      <TextField
        label={t("options.account.apps.name")}
        autoComplete="off"
        maxLength={60}
        autoFocus
        value={name}
        onChange={setName}
      />
    </FormDialog>
  );
}

function KeyDialog({ app, onClose }: { app: NewReadingApp; onClose: () => void }) {
  const { t } = useTranslation();
  const { name, canAdminister } = useAccount();
  // Only whoever administers can ask for the addresses of the server.
  const { data: network, isLoading } = useQuery({ ...adminQueries.network, enabled: canAdminister });
  const address = isLoading ? "" : opdsAddress(window.location, network);
  return (
    <Dialog
      title={t("options.account.apps.ready", { name: app.name })}
      text={t("options.account.apps.readyText")}
      onClose={onClose}
      actions={
        <Button variant="primary" onClick={onClose}>
          {t("actions.done")}
        </Button>
      }
    >
      <div className={sections.fields}>
        <CopyField
          label={t("options.account.apps.address")}
          value={address}
          copy={t("options.account.apps.copyAddress")}
        />
        <CopyField
          label={t("options.account.apps.key")}
          hint={t("options.account.apps.user", { name })}
          value={app.key}
          copy={t("options.account.apps.copyKey")}
        />
        {address && isOnlyHere(new URL(address)) && (
          <Notice tone="warning">{t("options.account.apps.onlyHere")}</Notice>
        )}
      </div>
    </Dialog>
  );
}

function CopyField({
  label,
  hint,
  value,
  copy,
}: {
  label: string;
  hint?: string;
  value: string;
  copy: string;
}) {
  const { t } = useTranslation();
  const [isCopied, setCopied] = useState(false);
  return (
    <div className={sections.copied}>
      <TextField
        readOnly
        label={label}
        hint={isCopied ? t("options.account.apps.copied") : hint}
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={() => {}}
      />
      <IconButton label={copy} onClick={() => void copyText(value).then(setCopied)}>
        <Copy size="1.25rem" aria-hidden />
      </IconButton>
    </div>
  );
}
