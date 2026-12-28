import { type DragEvent, type ReactNode, useRef, useState } from "react";
import styles from "./drop-zone.module.css";

/** A place to drop files, with the buttons that choose them for those who do not drag. */
export function DropZone({
  icon,
  title,
  dropTitle,
  actions,
  onDrop,
}: {
  icon: ReactNode;
  title: ReactNode;
  /** While there are files over it. */
  dropTitle: string;
  actions: ReactNode;
  onDrop: (data: DataTransfer) => void;
}) {
  const [isOver, setOver] = useState(false);
  // Going over what is inside also enters and leaves.
  const depth = useRef(0);
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  const leave = () => {
    depth.current = 0;
    setOver(false);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: dropping is one more way, and its buttons do the same.
    <div
      className={styles.zone}
      data-over={isOver || undefined}
      onDragEnter={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        leave();
        onDrop(event.dataTransfer);
      }}
    >
      {icon}
      <p>{isOver ? dropTitle : title}</p>
      <div className={styles.actions}>{actions}</div>
    </div>
  );
}
