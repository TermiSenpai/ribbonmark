import {
  type Invitation,
  type LibraryDetail,
  type Permissions,
  type Person,
  type Role,
  roles,
} from "@app/api-contract";
import { formatTimeAgo } from "@app/i18n";
import {
  Avatar,
  Badge,
  Button,
  ChipChecks,
  Dialog,
  IconButton,
  iconButtonClass,
  ListRows,
  Menu,
  Notice,
  Panel,
  SelectField,
  TextField,
} from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Copy, Ellipsis, KeyRound, Link2, Plus, Trash2, UserCog, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { useAccount } from "../../account/session.ts";
import { useAttempt } from "../../account/use-attempt.ts";
import { adminQueries, refreshAdmin } from "../../admin-queries.ts";
import { api } from "../../api.ts";
import { daysLeft, invitationLink, isOnlyHere, librariesText, libraryName } from "../../connectors/admin.ts";
import { copyText } from "../../copy-text.ts";
import styles from "./admin.module.css";
import { AdminFrame } from "./frame.tsx";

const NOW_MS = 5 * 60_000;

type Open =
  | { what: "invite" }
  | { what: "link"; invitation: Invitation }
  | { what: "permissions" | "remove"; person: Person };

export function PeoplePage() {
  const { t, i18n } = useTranslation();
  const account = useAccount();
  const { data: people } = useQuery(adminQueries.people);
  const { data: invitations = [] } = useQuery(adminQueries.invitations);
  const { data: libraries = [] } = useQuery(adminQueries.libraries);
  const { attempt, problem } = useAttempt();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  const seenText = ({ id, lastSeenAt }: Person) => {
    if (id === account.id) return t("people.now");
    if (!lastSeenAt) return t("people.never");
    const seen = new Date(lastSeenAt);
    return Date.now() - seen.getTime() < NOW_MS ? t("people.now") : formatTimeAgo(seen, i18n.language, t);
  };
  const reset = (person: Person) =>
    attempt(async () => {
      setOpen({ what: "link", invitation: await api.admin.resetPassword(person.id) });
      await refreshAdmin();
    });

  return (
    <AdminFrame
      page="people"
      problem={problem}
      text={
        people &&
        (invitations.length === 0
          ? t("people.count", { count: people.length })
          : t("people.summary", {
              people: t("people.count", { count: people.length }),
              pending: t("people.pending", { count: invitations.length }),
            }))
      }
      actions={
        <Button variant="primary" onClick={() => setOpen({ what: "invite" })}>
          <Plus size="1.125rem" aria-hidden />
          {t("people.invite")}
        </Button>
      }
    >
      <ListRows
        rows={(people ?? []).map((person) => ({
          id: person.id,
          icon: <Avatar name={person.name} />,
          title: person.name,
          detail: `${librariesText(person, libraries, i18n.language, t)}, ${seenText(person).toLocaleLowerCase(i18n.language)}`,
          aside: (
            <>
              <Badge
                tone={person.role === "admin" ? "accent" : person.role === "editor" ? "info" : "neutral"}
              >
                {t(`role.${person.role}`)}
              </Badge>
              {person.id !== account.id && (
                <Menu
                  label={t("people.menu", { name: person.name })}
                  className={iconButtonClass()}
                  items={[
                    {
                      id: "permissions",
                      label: t("people.permissions"),
                      icon: <UserCog size="1.125rem" aria-hidden />,
                      onSelect: () => setOpen({ what: "permissions", person }),
                    },
                    {
                      id: "reset",
                      label: t("people.reset"),
                      icon: <KeyRound size="1.125rem" aria-hidden />,
                      onSelect: () => void reset(person),
                    },
                    "separator",
                    {
                      id: "remove",
                      label: t("people.remove"),
                      icon: <Trash2 size="1.125rem" aria-hidden />,
                      danger: true,
                      onSelect: () => setOpen({ what: "remove", person }),
                    },
                  ]}
                >
                  <Ellipsis size="1.25rem" aria-hidden />
                </Menu>
              )}
            </>
          ),
        }))}
      />
      {invitations.length > 0 && (
        <Panel title={t("people.invitations")}>
          <ListRows
            rows={invitations.map((invitation) => ({
              id: invitation.id,
              icon: <Link2 size="1.25rem" aria-hidden />,
              title:
                invitation.person === null
                  ? t("people.invitation", {
                      role: t(`role.${invitation.role}`),
                      libraries: librariesText(invitation, libraries, i18n.language, t),
                    })
                  : t("people.resetLink", { name: invitation.person }),
              detail: t("people.expires", { count: daysLeft(invitation.expiresAt) }),
              aside: (
                <>
                  <IconButton label={t("people.copy")} onClick={() => setOpen({ what: "link", invitation })}>
                    <Copy size="1.25rem" aria-hidden />
                  </IconButton>
                  <IconButton
                    label={t("people.cancel")}
                    onClick={() =>
                      void attempt(async () => {
                        await api.admin.cancelInvitation(invitation.id);
                        await refreshAdmin();
                      })
                    }
                  >
                    <X size="1.25rem" aria-hidden />
                  </IconButton>
                </>
              ),
            }))}
          />
        </Panel>
      )}
      {open?.what === "invite" && (
        <PermissionsDialog
          title={t("people.inviteTitle")}
          text={t("people.inviteText")}
          action={t("people.createLink")}
          libraries={libraries}
          onSave={async (permissions) => {
            const invitation = await api.admin.invite(permissions);
            await refreshAdmin();
            setOpen({ what: "link", invitation });
          }}
          // When it is done, its link is already in its place.
          onClose={() => setOpen((now) => (now?.what === "invite" ? null : now))}
        />
      )}
      {open?.what === "permissions" && (
        <PermissionsDialog
          title={t("people.editTitle", { name: open.person.name })}
          action={t("people.save")}
          libraries={libraries}
          before={open.person}
          onSave={async (permissions) => {
            await api.admin.setPermissions(open.person.id, permissions);
            await refreshAdmin();
          }}
          onClose={close}
        />
      )}
      {open?.what === "remove" && (
        <FormDialog
          danger
          title={t("people.removeTitle", { name: open.person.name })}
          text={t("people.removeText")}
          action={t("people.remove")}
          onSubmit={async () => {
            await api.admin.deletePerson(open.person.id);
            await refreshAdmin();
          }}
          onClose={close}
        />
      )}
      {open?.what === "link" && <LinkDialog invitation={open.invitation} onClose={close} />}
    </AdminFrame>
  );
}

/** The ages that are usually written in works. A work for adults is not for a child in any case. */
const AGES = [3, 7, 12, 16];
const USUAL_AGE = 12;

/** What somebody can do, and with which libraries. */
function PermissionsDialog({
  title,
  text,
  action,
  libraries,
  before,
  onSave,
  onClose,
}: {
  title: string;
  text?: string;
  action: string;
  libraries: LibraryDetail[];
  before?: Permissions;
  onSave: (permissions: Permissions) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [role, setRole] = useState<Role>(before?.role ?? "reader");
  const [libraryIds, setLibraryIds] = useState<string[]>(before?.libraryIds ?? libraries.map(({ id }) => id));
  const [maxAge, setMaxAge] = useState(before?.maxAge ?? USUAL_AGE);
  const ages = [...new Set([...AGES, maxAge])].sort((a, b) => a - b);
  return (
    <FormDialog
      title={title}
      text={text}
      action={action}
      onSubmit={() => onSave({ role, libraryIds, maxAge: role === "child" ? maxAge : null })}
      onClose={onClose}
    >
      <SelectField
        label={t("people.role")}
        value={role}
        options={[...roles].reverse().map((value) => ({ value, label: t(`role.${value}Text`) }))}
        onChange={setRole}
      />
      {role !== "admin" && (
        <ChipChecks
          label={t("people.libraries")}
          options={libraries.map((library) => ({ value: library.id, label: libraryName(library, t) }))}
          value={libraryIds}
          onChange={setLibraryIds}
        />
      )}
      {role === "child" && (
        <div className={styles.withHint}>
          <SelectField
            label={t("people.age")}
            value={String(maxAge)}
            options={ages.map((age) => ({ value: String(age), label: `+${age}` }))}
            onChange={(value) => setMaxAge(Number(value))}
          />
          <p>{t("people.ageHint")}</p>
        </div>
      )}
    </FormDialog>
  );
}

function LinkDialog({ invitation, onClose }: { invitation: Invitation; onClose: () => void }) {
  const { t } = useTranslation();
  const { data: network, isPending } = useQuery(adminQueries.network);
  const [isCopied, setCopied] = useState(false);
  const { person, token } = invitation;
  const link = invitationLink(token, window.location, network);
  return (
    <Dialog
      title={person === null ? t("people.linkTitle") : t("people.resetTitle", { name: person })}
      text={person === null ? t("people.linkText") : t("people.resetText")}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("actions.close")}
          </Button>
          <Button
            variant="primary"
            disabled={isPending}
            onClick={() => void copyText(link).then((isDone) => setCopied(isDone))}
          >
            <Copy size="1.125rem" aria-hidden />
            <span aria-live="polite">{isCopied ? t("people.copied") : t("people.copy")}</span>
          </Button>
        </>
      }
    >
      <TextField
        readOnly
        label={t("people.link")}
        value={isPending ? "" : link}
        onFocus={(event) => event.currentTarget.select()}
        onChange={() => {}}
      />
      {!isPending && isOnlyHere(new URL(link)) && <Notice tone="warning">{t("people.linkHere")}</Notice>}
    </Dialog>
  );
}
