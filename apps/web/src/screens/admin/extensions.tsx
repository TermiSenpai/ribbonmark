import type {
  Extension,
  ExtensionPreview,
  ExtensionRepository,
  ExtensionSetting,
  ExtensionSource,
} from "@app/api-contract";
import { MAX_EXTENSION } from "@app/api-contract";
import {
  Badge,
  Banner,
  Button,
  Dialog,
  IconButton,
  iconButtonClass,
  ListRows,
  Menu,
  Notice,
  Panel,
  SelectField,
  SettingRow,
  Switch,
  SwitchRow,
  TextField,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import {
  Blocks,
  Ellipsis,
  FileCode,
  FileUp,
  FolderOpen,
  Plus,
  RefreshCw,
  Rss,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { useAttempt } from "../../account/use-attempt.ts";
import { adminQueries, refreshExtensions } from "../../admin-queries.ts";
import { api } from "../../api.ts";
import { addressesOf } from "../../connectors/catalogs.ts";
import { codeText } from "../../i18n.ts";
import { useMedia } from "../../library/use-media.ts";
import styles from "./admin.module.css";
import { AdminFrame, useIsPhone } from "./frame.tsx";

const intervals = [0, 360, 1440, 10_080] as const;
const icons: Record<string, typeof Rss> = { "official.opds": Rss, "official.webdav": FolderOpen };

type Asking =
  | { what: "repository" }
  | { what: "install"; source: ExtensionSource; preview: ExtensionPreview; from: string }
  | { what: "remove"; extension: Extension }
  | { what: "removeRepository"; repository: ExtensionRepository };

/** The extensions that there are, with what each one can do, and the places where there are more. */
export function ExtensionsPage({ open: openId }: { open?: string | undefined }) {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  // Beside the menu there is no room for what each one is for.
  const isNarrow = useMedia("(width < 70rem)");
  const navigate = useNavigate();
  const { data: extensions = [] } = useQuery(adminQueries.extensions);
  const { data: repositories = [] } = useQuery(adminQueries.repositories);
  const { attempt, problem, isBusy } = useAttempt();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [isTooLarge, setTooLarge] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const close = () => setAsking(null);
  // On a phone the list and what one of them can do are two pages.
  const open = extensions.find(({ id }) => id === openId) ?? (isPhone ? undefined : extensions[0]);
  const show = (id: string) =>
    void navigate({
      to: "/admin/$page",
      params: { page: "extensions" },
      search: { open: id },
      replace: !isPhone,
      resetScroll: isPhone,
    });

  const look = (source: ExtensionSource, from: string) =>
    attempt(async () => {
      const preview = await api.admin.previewExtension(source);
      setAsking({ what: "install", source, preview, from });
    });
  const lookAtFile = async (chosen: File) => {
    setTooLarge(chosen.size > MAX_EXTENSION);
    if (chosen.size > MAX_EXTENSION) return;
    await look({ type: "file", code: await chosen.text() }, t("extensions.aFile"));
  };
  const turn = (extension: Extension, enabled: boolean) => {
    // It does nothing until what it needs is written.
    if (enabled && !extension.isComplete) show(extension.id);
    void attempt(() => api.admin.changeExtension(extension.id, { enabled }).then(refreshExtensions));
  };
  const installFrom = (repository: ExtensionRepository, extensionId: string) =>
    void look({ type: "repository", repositoryId: repository.id, extensionId }, repository.name);
  const update = ({ id }: Extension) => {
    const repository = repositories.find((one) => one.extensions.some((extension) => extension.id === id));
    if (repository) installFrom(repository, id);
  };
  const detail = open && (
    <ExtensionDetail
      key={open.id}
      extension={open}
      onUpdate={() => update(open)}
      onRemove={() => setAsking({ what: "remove", extension: open })}
    />
  );
  const dialogs = (
    <>
      {asking?.what === "repository" && <RepositoryDialog onClose={close} />}
      {asking?.what === "install" && <InstallDialog {...asking} onInstalled={show} onClose={close} />}
      {asking?.what === "remove" && (
        <FormDialog
          danger
          title={t("extensions.removeTitle", { name: asking.extension.name })}
          text={t("extensions.removeText")}
          action={t("extensions.remove")}
          onSubmit={async () => {
            await api.admin.removeExtension(asking.extension.id);
            await navigate({ to: "/admin/$page", params: { page: "extensions" }, replace: true });
            await refreshExtensions();
          }}
          onClose={close}
        />
      )}
      {asking?.what === "removeRepository" && (
        <FormDialog
          danger
          title={t("extensions.removeRepositoryTitle", { name: asking.repository.name })}
          text={t("extensions.removeRepositoryText")}
          action={t("extensions.removeRepository")}
          onSubmit={async () => {
            await api.admin.removeRepository(asking.repository.id);
            await refreshExtensions();
          }}
          onClose={close}
        />
      )}
    </>
  );

  if (isPhone && open) {
    return (
      <AdminFrame
        page="extensions"
        title={open.name}
        text={open.description}
        problem={problem}
        back={{
          label: t("extensions.back"),
          link: <Link to="/admin/$page" params={{ page: "extensions" }} />,
        }}
      >
        {detail}
        {dialogs}
      </AdminFrame>
    );
  }
  return (
    <AdminFrame
      page="extensions"
      text={t("extensions.text")}
      problem={isTooLarge ? t("extensions.tooLarge") : problem}
      actions={
        <>
          <Button iconOnPhone onClick={() => setAsking({ what: "repository" })}>
            <Plus size="1.125rem" aria-hidden />
            <span>{t("extensions.addRepository")}</span>
          </Button>
          <input
            ref={file}
            type="file"
            accept=".js,text/javascript"
            hidden
            onChange={({ currentTarget }) => {
              const [chosen] = currentTarget.files ?? [];
              if (chosen) void lookAtFile(chosen);
              currentTarget.value = "";
            }}
          />
          <Menu
            label={t("extensions.more")}
            className={iconButtonClass()}
            items={[
              {
                id: "file",
                label: t("extensions.file"),
                icon: <FileUp size="1.125rem" aria-hidden />,
                onSelect: () => file.current?.click(),
              },
            ]}
          >
            <Ellipsis size="1.25rem" aria-hidden />
          </Menu>
        </>
      }
    >
      <Banner icon={<ShieldAlert size="1.25rem" aria-hidden />}>{t("extensions.warning")}</Banner>
      <Panel title={t("extensions.installed")}>
        <ListRows
          rows={extensions.map((extension) => {
            const { id, name, description, enabled } = extension;
            const Icon = icons[id] ?? FileCode;
            return {
              id,
              icon: <Icon size="1.25rem" aria-hidden />,
              title: name,
              detail: isNarrow ? originText(extension, t) : description,
              current: id === open?.id,
              onSelect: () => show(id),
              aside: (
                <>
                  {!isNarrow && <ExtensionBadge extension={extension} />}
                  {!isPhone && (
                    <IconButton label={t("extensions.settings", { name })} onClick={() => show(id)}>
                      <SlidersHorizontal size="1.25rem" aria-hidden />
                    </IconButton>
                  )}
                  <Switch
                    label={t("extensions.use", { name })}
                    checked={enabled}
                    disabled={isBusy}
                    onChange={(next) => turn(extension, next)}
                  />
                </>
              ),
            };
          })}
        />
      </Panel>
      {detail}
      {repositories.map((repository) => (
        <Panel
          key={repository.id}
          title={repository.name}
          action={
            <Menu
              label={t("extensions.repositoryMenu", { name: repository.name })}
              className={iconButtonClass()}
              items={[
                {
                  id: "refresh",
                  label: t("extensions.refresh"),
                  icon: <RefreshCw size="1.125rem" aria-hidden />,
                  onSelect: () =>
                    void attempt(() => api.admin.refreshRepository(repository.id).then(refreshExtensions)),
                },
                {
                  id: "remove",
                  label: t("extensions.removeRepository"),
                  icon: <Trash2 size="1.125rem" aria-hidden />,
                  danger: true,
                  onSelect: () => setAsking({ what: "removeRepository", repository }),
                },
              ]}
            >
              <Ellipsis size="1.25rem" aria-hidden />
            </Menu>
          }
        >
          {repository.error && <Notice tone="warning">{codeText(t, repository.error)}</Notice>}
          {repository.extensions.length === 0 && (
            <p className={styles.quiet}>{t("extensions.repositoryEmpty")}</p>
          )}
          <ListRows
            rows={repository.extensions.map(({ id, name, description, version, installed }) => ({
              id,
              icon: <Blocks size="1.25rem" aria-hidden />,
              title: name,
              detail: t("extensions.detail", { description, version }).trim(),
              aside:
                installed === version ? (
                  <Badge>{t("extensions.alreadyInstalled")}</Badge>
                ) : (
                  <Button
                    disabled={isBusy}
                    aria-label={installed ? undefined : t("extensions.installName", { name })}
                    onClick={() => installFrom(repository, id)}
                  >
                    {t(installed ? "extensions.update" : "extensions.install")}
                  </Button>
                ),
            }))}
          />
        </Panel>
      ))}
      {dialogs}
    </AdminFrame>
  );
}

function originText({ origin, repository }: Extension, t: TFunction) {
  if (origin === "official") return t("extensions.official");
  return origin === "file" ? t("extensions.fromFile") : (repository ?? t("extensions.fromGone"));
}

function ExtensionBadge({ extension }: { extension: Extension }) {
  const { t } = useTranslation();
  const { enabled, isComplete, update, origin } = extension;
  if (enabled && !isComplete) return <Badge tone="warning">{t("extensions.unfinished")}</Badge>;
  if (update) return <Badge tone="info">{t("extensions.updatable")}</Badge>;
  return <Badge tone={origin === "official" ? "success" : "neutral"}>{originText(extension, t)}</Badge>;
}

/** What one of them can do, and what it needs to know. */
function ExtensionDetail({
  extension,
  onUpdate,
  onRemove,
}: {
  extension: Extension;
  onUpdate: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { attempt, problem } = useAttempt();
  const isPhone = useIsPhone();
  const { id, name, version, origin, update, followed, canFollow, checkEvery, settings } = extension;
  const places = addressesOf(extension);
  return (
    <>
      {isPhone && (
        <SwitchRow
          label={t("extensions.use", { name })}
          checked={extension.enabled}
          onChange={(enabled) =>
            void attempt(() => api.admin.changeExtension(id, { enabled }).then(refreshExtensions))
          }
        />
      )}
      {settings.length > 0 && <SettingsForm extension={extension} />}
      <Panel title={t("extensions.permissions", { name })}>
        <div>
          <SettingRow label={t("extensions.connect")} text={t("extensions.connectText")}>
            <span className={styles.places}>
              {places.length === 0
                ? t("extensions.connectNone")
                : places.map((place) => <span key={place}>{place}</span>)}
            </span>
          </SettingRow>
          <SettingRow label={t("extensions.library")} text={t("extensions.libraryText")}>
            <Badge>{t("extensions.notAllowed")}</Badge>
          </SettingRow>
          {canFollow && (
            <SettingRow
              label={t("extensions.check")}
              text={followed > 0 ? t("extensions.followed", { count: followed }) : t("extensions.checkText")}
              problem={problem}
            >
              <SelectField
                hideLabel
                label={t("extensions.check")}
                value={String(checkEvery)}
                options={intervals.map((minutes) => ({
                  value: String(minutes),
                  label: t(`extensions.every.${minutes}`),
                }))}
                onChange={(value) => {
                  const every = intervals.find((minutes) => String(minutes) === value);
                  if (every === undefined) return;
                  void attempt(() =>
                    api.admin.changeExtension(id, { checkEvery: every }).then(refreshExtensions),
                  );
                }}
              />
            </SettingRow>
          )}
          <SettingRow
            label={t("extensions.version", { version })}
            text={update ? t("extensions.newVersion", { version: update }) : originText(extension, t)}
          >
            {(update || origin !== "official") && (
              <span className={styles.buttons}>
                {update && <Button onClick={onUpdate}>{t("extensions.update")}</Button>}
                {origin !== "official" && (
                  <Button variant="ghost" onClick={onRemove}>
                    <Trash2 size="1.125rem" aria-hidden />
                    {t("extensions.remove")}
                  </Button>
                )}
              </span>
            )}
          </SettingRow>
        </div>
      </Panel>
    </>
  );
}

type Values = Record<string, string | boolean | null>;

function SettingsForm({ extension }: { extension: Extension }) {
  const { t } = useTranslation();
  const { attempt, problem, isBusy } = useAttempt();
  /** Only what has been changed. */
  const [changed, setChanged] = useState<Values>({});
  const [isSaved, setSaved] = useState(false);
  const change = (key: string, value: string | boolean | null) => {
    setSaved(false);
    setChanged({ ...changed, [key]: value });
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const settings = Object.fromEntries(
      Object.entries(changed).map(([key, value]) => [key, value === "" ? null : value]),
    );
    const isDone = await attempt(async () => {
      await api.admin.changeExtension(extension.id, { settings });
      await refreshExtensions();
    });
    if (!isDone) return;
    setChanged({});
    setSaved(true);
  };
  return (
    <Panel title={t("extensions.options")}>
      <form className={styles.settings} noValidate onSubmit={(event) => void save(event)}>
        {!extension.isComplete && <Notice>{t("extensions.needs")}</Notice>}
        {extension.settings.map((setting) => (
          <SettingField
            key={setting.key}
            setting={setting}
            changed={changed[setting.key]}
            onChange={(value) => change(setting.key, value)}
          />
        ))}
        <div role="alert">{problem && <Notice tone="warning">{problem}</Notice>}</div>
        <span className={styles.buttons}>
          <Button type="submit" disabled={isBusy || Object.keys(changed).length === 0}>
            {t("extensions.save")}
          </Button>
          <span role="status" className={styles.quiet}>
            {isSaved && t("extensions.saved")}
          </span>
        </span>
      </form>
    </Panel>
  );
}

function SettingField({
  setting: { type, label, help, options, value, isSet },
  changed,
  onChange,
}: {
  setting: ExtensionSetting;
  changed: string | boolean | null | undefined;
  onChange: (value: string | boolean | null) => void;
}) {
  const { t } = useTranslation();
  const now = changed === undefined ? value : changed;
  if (type === "switch") {
    return (
      <SwitchRow label={label} {...(help && { text: help })} checked={now === true} onChange={onChange} />
    );
  }
  if (type === "choice") {
    return (
      <SelectField
        label={label}
        options={options}
        value={String(now ?? options[0]?.value ?? "")}
        onChange={onChange}
      />
    );
  }
  const isKept = type === "password" && isSet && changed === undefined;
  return (
    <div className={styles.field}>
      <TextField
        label={label}
        hint={isKept ? t("extensions.passwordSet") : help}
        type={type === "password" ? "password" : "text"}
        inputMode={type === "address" ? "url" : undefined}
        autoComplete={type === "password" ? "new-password" : "off"}
        autoCapitalize="none"
        spellCheck={false}
        maxLength={2000}
        value={typeof now === "string" ? now : ""}
        onChange={onChange}
      />
      {isKept && (
        <Button variant="ghost" onClick={() => onChange(null)}>
          {t("extensions.forget", { label })}
        </Button>
      )}
    </div>
  );
}

function RepositoryDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  return (
    <FormDialog
      title={t("extensions.repositoryTitle")}
      text={t("extensions.repositoryText")}
      action={t("extensions.add")}
      ready={url.trim() !== ""}
      onSubmit={async () => {
        await api.admin.addRepository(url.trim());
        await refreshExtensions();
      }}
      onClose={onClose}
    >
      <TextField
        label={t("extensions.address")}
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={2000}
        autoFocus
        value={url}
        onChange={setUrl}
      />
    </FormDialog>
  );
}

/** What it asks for, before it is here. */
function InstallDialog({
  source,
  preview,
  from,
  onInstalled,
  onClose,
}: {
  source: ExtensionSource;
  preview: ExtensionPreview;
  from: string;
  onInstalled: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { attempt, problem, isBusy } = useAttempt();
  const { name, version, replaces, asksForAddress } = preview;
  const hosts = replaces === null ? preview.hosts : preview.newHosts;
  const places = [...hosts, ...(asksForAddress && replaces === null ? [t("extensions.ownAddress")] : [])];
  const install = async () => {
    let id = "";
    const isDone = await attempt(async () => {
      ({ id } = await api.admin.installExtension(source, preview.sha256));
      await refreshExtensions();
    });
    if (!isDone) return;
    onClose();
    onInstalled(id);
  };
  return (
    <Dialog
      title={t(replaces === null ? "extensions.installTitle" : "extensions.updateTitle", { name })}
      text={t("extensions.from", { version, source: from })}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" disabled={isBusy} onClick={() => void install()}>
            {t(replaces === null ? "extensions.install" : "extensions.update")}
          </Button>
        </>
      }
    >
      <div className={styles.asked}>
        {(replaces === null || places.length > 0) && (
          <>
            <strong>{t(replaces === null ? "extensions.willConnect" : "extensions.newConnect")}</strong>
            <ul>
              {(places.length > 0 ? places : [t("extensions.connectNone")]).map((place) => (
                <li key={place}>{place}</li>
              ))}
            </ul>
          </>
        )}
        <p>{t("extensions.cannot")}</p>
        <div role="alert">{problem && <Notice tone="warning">{problem}</Notice>}</div>
      </div>
    </Dialog>
  );
}
