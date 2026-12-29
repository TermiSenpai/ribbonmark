import type { FolderList } from "@app/api-contract";
import { ListRows } from "@app/ui";
import { Folder, FolderUp } from "lucide-react";
import { useTranslation } from "react-i18next";

/** The folders inside one of the server, to go through them. */
export function FolderRows({
  listing: { path, parent, folders },
  onOpen,
}: {
  listing: FolderList;
  /** Null is the list of disks. */
  onOpen: (path: string | null) => void;
}) {
  const { t } = useTranslation();
  const chaptersIn = (count: number) => (count === 0 ? t("folder.none") : t("work.chapters", { count }));
  return (
    <ListRows
      rows={[
        ...(path !== null
          ? [
              {
                id: "..",
                icon: <FolderUp size="1.25rem" aria-hidden />,
                title: parent ? nameOf(parent) : t("folder.disks"),
                detail: t("folder.parent"),
                onSelect: () => onOpen(parent),
              },
            ]
          : []),
        ...folders.map((folder) => ({
          id: folder.path,
          icon: <Folder size="1.25rem" aria-hidden />,
          title: folder.name,
          detail: path === null ? undefined : chaptersIn(folder.chapters),
          onSelect: () => onOpen(folder.path),
        })),
      ]}
    />
  );
}

const nameOf = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
