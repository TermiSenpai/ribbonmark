import type { ChosenFile } from "./sender.ts";

/** What can be read here, with the media that go with it. */
const ACCEPTED =
  ".epub,.docx,.md,.markdown,.txt,.html,.htm,.xhtml,.zip,.yaml,.yml,.vtt,.srt,image/*,video/*,audio/*";

/** Opens the file chooser of the system. Without a choice the list is empty. */
export function chooseFiles(what: "files" | "folder"): Promise<ChosenFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (what === "folder") input.webkitdirectory = true;
    else input.accept = ACCEPTED;
    const chosen = () =>
      [...(input.files ?? [])].map((file) => ({ name: file.webkitRelativePath || file.name, file }));
    input.addEventListener("change", () => resolve(chosen()));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

export const canChooseFolders = () => "webkitdirectory" in HTMLInputElement.prototype;

/** The files that were dropped, and the ones in the folders. Call it before waiting for anything. */
export async function droppedFiles(data: DataTransfer): Promise<ChosenFile[]> {
  const entries = [...data.items].flatMap((item) => (item.kind === "file" ? [item.webkitGetAsEntry()] : []));
  const loose = [...data.files].map((file) => ({ name: file.name, file }));
  if (!entries.some((entry) => entry?.isDirectory)) return loose;
  const found: ChosenFile[] = [];
  for (const entry of entries) if (entry) await collect(entry, "", found);
  return found;
}

async function collect(entry: FileSystemEntry, folder: string, found: ChosenFile[]) {
  const name = `${folder}${entry.name}`;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    found.push({ name, file });
    return;
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  for (;;) {
    // They come a hundred at a time.
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (some.length === 0) return;
    for (const child of some) await collect(child, `${name}/`, found);
  }
}
