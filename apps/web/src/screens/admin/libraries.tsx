import type { LibraryDetail } from "@app/api-contract";
import { Button, ChipChecks, iconButtonClass, ListRows, Menu, TextField } from "@app/ui";
import { useQuery } from "@tanstack/react-query";
import { Ellipsis, LibraryBig, PenLine, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../../account/form-dialog.tsx";
import { adminQueries, refreshLibraries } from "../../admin-queries.ts";
import { api } from "../../api.ts";
import { libraryName } from "../../connectors/admin.ts";
import { sizeText } from "../../connectors/files.ts";
import { AdminFrame, useIsPhone } from "./frame.tsx";

type Open = { what: "name"; library?: LibraryDetail } | { what: "people" | "remove"; library: LibraryDetail };

export function LibrariesPage() {
  const { t, i18n } = useTranslation();
  const isPhone = useIsPhone();
  const { data: libraries = [] } = useQuery(adminQueries.libraries);
  const { data: people = [] } = useQuery(adminQueries.people);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const seenBy = (library: LibraryDetail) =>
    people.filter(({ id, role }) => role === "admin" || library.people.includes(id)).length;

  return (
    <AdminFrame
      page="libraries"
      text={t("libraries.text")}
      actions={
        <Button variant="primary" onClick={() => setOpen({ what: "name" })}>
          <Plus size="1.125rem" aria-hidden />
          {t("libraries.create")}
        </Button>
      }
    >
      <ListRows
        rows={libraries.map((library) => {
          const name = libraryName(library, t);
          const persons = t("people.count", { count: seenBy(library) });
          const detail = t("libraries.detail", {
            works: t("library.works", { count: library.works }),
            size: sizeText(library.size, i18n.language),
          });
          return {
            id: library.id,
            icon: <LibraryBig size="1.25rem" aria-hidden />,
            title: name,
            detail: isPhone ? `${detail}, ${persons}` : detail,
            aside: (
              <>
                {!isPhone && <span>{persons}</span>}
                {!isPhone && (
                  <Button onClick={() => setOpen({ what: "people", library })}>
                    {t("libraries.permissions")}
                  </Button>
                )}
                <Menu
                  label={t("libraries.menu", { name })}
                  className={iconButtonClass()}
                  items={[
                    {
                      id: "people",
                      label: t("libraries.permissions"),
                      icon: <Users size="1.125rem" aria-hidden />,
                      onSelect: () => setOpen({ what: "people", library }),
                    },
                    {
                      id: "rename",
                      label: t("libraries.rename"),
                      icon: <PenLine size="1.125rem" aria-hidden />,
                      onSelect: () => setOpen({ what: "name", library }),
                    },
                    {
                      id: "remove",
                      label: t("libraries.remove"),
                      icon: <Trash2 size="1.125rem" aria-hidden />,
                      danger: true,
                      onSelect: () => setOpen({ what: "remove", library }),
                    },
                  ]}
                >
                  <Ellipsis size="1.25rem" aria-hidden />
                </Menu>
              </>
            ),
          };
        })}
      />
      {open?.what === "name" && <NameDialog library={open.library} onClose={close} />}
      {open?.what === "people" && <SeenByDialog library={open.library} onClose={close} />}
      {open?.what === "remove" && (
        <FormDialog
          danger
          title={t("libraries.removeTitle", { name: libraryName(open.library, t) })}
          text={t("libraries.removeText")}
          action={t("libraries.remove")}
          onSubmit={async () => {
            await api.admin.deleteLibrary(open.library.id);
            await refreshLibraries();
          }}
          onClose={close}
        />
      )}
    </AdminFrame>
  );
}

function NameDialog({ library, onClose }: { library: LibraryDetail | undefined; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(library ? libraryName(library, t) : "");
  return (
    <FormDialog
      title={library ? t("libraries.renameTitle") : t("libraries.createTitle")}
      action={library ? t("people.save") : t("libraries.create")}
      ready={name.trim() !== ""}
      onSubmit={async () => {
        if (library) await api.admin.renameLibrary(library.id, name.trim());
        else await api.admin.createLibrary(name.trim());
        await refreshLibraries();
      }}
      onClose={onClose}
    >
      <TextField
        label={t("libraries.name")}
        maxLength={100}
        autoComplete="off"
        autoFocus
        value={name}
        onChange={setName}
      />
    </FormDialog>
  );
}

function SeenByDialog({ library, onClose }: { library: LibraryDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery(adminQueries.people);
  const others = data.filter(({ role }) => role !== "admin");
  const [chosen, setChosen] = useState<string[]>(library.people);
  return (
    <FormDialog
      title={t("libraries.peopleTitle", { name: libraryName(library, t) })}
      text={t("libraries.peopleText")}
      action={t("people.save")}
      ready={others.length > 0}
      onSubmit={async () => {
        await api.admin.setLibraryPeople(library.id, chosen);
        await refreshLibraries();
      }}
      onClose={onClose}
    >
      {others.length === 0 ? (
        <p>{t("libraries.nobody")}</p>
      ) : (
        <ChipChecks
          label={t("admin.pages.people")}
          options={others.map(({ id, name }) => ({ value: id, label: name }))}
          value={chosen}
          onChange={setChosen}
        />
      )}
    </FormDialog>
  );
}
