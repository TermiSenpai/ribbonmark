import { Moon, Sun } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { cx } from "../cx.ts";
import styles from "./app-shell.module.css";
import { IconButton } from "./button.tsx";

export type Section = {
  id: string;
  label: string;
  icon: ReactNode;
  link: ReactElement<{ className?: string; children?: ReactNode; "aria-current"?: "page" | undefined }>;
  active: boolean;
};

export type AppShellProps = {
  appName: string;
  logo: ReactNode;
  navLabel: string;
  sections: Section[];
  /** The mode in use, and what the button that changes it says. */
  mode: "light" | "dark";
  modeLabel: string;
  onToggleMode: () => void;
  children: ReactNode;
};

/** Side menu on wide screens, icons only on medium ones, and bars on phones. */
export function AppShell(props: AppShellProps) {
  const { appName, logo, navLabel, sections, mode, modeLabel, onToggleMode, children } = props;
  const ModeIcon = mode === "dark" ? Sun : Moon;
  const items = (itemClass: string | undefined) =>
    sections.map((section) => (
      <li key={section.id}>
        {cloneElement(section.link, {
          className: cx(itemClass, section.active && styles.active),
          "aria-current": section.active ? "page" : undefined,
          children: (
            <>
              {section.icon}
              <span className={styles.label}>{section.label}</span>
            </>
          ),
        })}
      </li>
    ));

  return (
    <div className={styles.shell}>
      <header className={styles.top}>
        <span className={styles.logo} role="img" aria-label={appName}>
          {logo}
        </span>
        <IconButton label={modeLabel} onClick={onToggleMode}>
          <ModeIcon size={20} aria-hidden />
        </IconButton>
      </header>
      <div className={styles.side}>
        <span className={styles.logo} role="img" aria-label={appName}>
          {logo}
        </span>
        <nav aria-label={navLabel}>
          <ul className={styles.items}>{items(styles.item)}</ul>
        </nav>
        <button
          type="button"
          className={cx(styles.item, styles.mode)}
          onClick={onToggleMode}
          title={modeLabel}
        >
          <ModeIcon size={20} aria-hidden />
          <span className={styles.label}>{modeLabel}</span>
        </button>
      </div>
      <main className={styles.main}>{children}</main>
      {/* One destination is no menu: the page you are on. */}
      {sections.length > 1 && (
        <nav className={styles.bottom} aria-label={navLabel}>
          <ul>{items(styles.tab)}</ul>
        </nav>
      )}
    </div>
  );
}
