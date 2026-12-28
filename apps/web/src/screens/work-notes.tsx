import { NoteBrowser } from "./notes.tsx";
import { useOpenWork } from "./work.tsx";

export function WorkNotes() {
  const { id } = useOpenWork();
  return <NoteBrowser workId={id} order="reading" />;
}
