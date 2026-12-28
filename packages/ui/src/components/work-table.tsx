import { cloneElement, type ReactNode, type Ref } from "react";
import type { LinkElement } from "../link.ts";
import { Badge, type BadgeTone } from "./badge.tsx";
import { Cover, type CoverProps } from "./cover.tsx";
import { Checkbox } from "./form-controls.tsx";
import { ProgressBar } from "./progress-bar.tsx";
import styles from "./work-table.module.css";

export type WorkTableRow = {
  id: string;
  title: string;
  authors: string;
  cover: CoverProps;
  link: LinkElement;
  kind: string;
  state: { label: string; tone: BadgeTone };
  progress: number;
  percent: string;
  lastRead: string;
  selected: boolean;
  selectLabel: string;
  menu: ReactNode;
};

/** Every work with its data, to change several at once. */
export function WorkTable({
  caption,
  headings,
  rows,
  allSelected,
  someSelected,
  selectAllLabel,
  onSelect,
  onSelectAll,
  ref,
}: {
  caption: string;
  headings: Record<"work" | "kind" | "state" | "progress" | "lastRead" | "menu", string>;
  rows: WorkTableRow[];
  allSelected: boolean;
  someSelected: boolean;
  selectAllLabel: string;
  onSelect: (id: string, selected: boolean) => void;
  onSelectAll: (selected: boolean) => void;
  ref?: Ref<HTMLTableSectionElement>;
}) {
  return (
    <table className={styles.table}>
      <caption className={styles.hidden}>{caption}</caption>
      <thead>
        <tr>
          <td>
            <Checkbox
              label={selectAllLabel}
              checked={allSelected}
              partial={someSelected && !allSelected}
              onChange={onSelectAll}
            />
          </td>
          <th scope="col" className={styles.work}>
            {headings.work}
          </th>
          <th scope="col">{headings.kind}</th>
          <th scope="col">{headings.state}</th>
          <th scope="col">{headings.progress}</th>
          <th scope="col">{headings.lastRead}</th>
          <th scope="col">
            <span className={styles.hidden}>{headings.menu}</span>
          </th>
        </tr>
      </thead>
      <tbody ref={ref}>
        {rows.map((row) => (
          <tr key={row.id} data-selected={row.selected || undefined}>
            <td>
              <Checkbox
                label={row.selectLabel}
                checked={row.selected}
                onChange={(selected) => onSelect(row.id, selected)}
              />
            </td>
            <th scope="row">
              <span className={styles.name}>
                <span className={styles.thumb}>
                  <Cover {...row.cover} sizes="3rem" />
                </span>
                <span className={styles.text}>
                  {cloneElement(row.link, { children: row.title })}
                  <span className={styles.muted}>{row.authors}</span>
                </span>
              </span>
            </th>
            <td className={styles.muted}>{row.kind}</td>
            <td>
              <Badge tone={row.state.tone}>{row.state.label}</Badge>
            </td>
            <td>
              <span className={styles.progress}>
                <ProgressBar value={row.progress} label={headings.progress} />
                <span aria-hidden>{row.percent}</span>
              </span>
            </td>
            <td className={styles.muted}>{row.lastRead}</td>
            <td>{row.menu}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What can be done with the chosen works. */
export function SelectionActions({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className={styles.selection}>
      <strong role="status">{text}</strong>
      <div>{children}</div>
    </div>
  );
}
