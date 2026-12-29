import { Moon, Sun } from "lucide-react";
import { cloneElement, type ReactNode } from "react";
import { cx } from "../cx.ts";
import type { LinkElement } from "../link.ts";
import styles from "./app-shell.module.css";
import { Avatar } from "./avatar.tsx";
import { IconButton, iconLink } from "./button.tsx";
import { Menu, type MenuItem } from "./menu.tsx";

export type Section = {
  id: string;
  label: string;
  icon: ReactNode;
  link: LinkElement;
  active: boolean;
};

export type AppShellProps = {
  appName: string;
  logo: ReactNode;
  navLabel: string;
  sections: Section[];
  /** The ones for medium screens and phones, where fewer fit. */
  compactSections?: Section[];
  /** Under the sections, on wide screens. */
  lists?: {
    title: string;
    link: LinkElement;
    items: { id: string; name: string; count: number; link: LinkElement; active: boolean }[];
  };
  /** Whoever is here: at the foot of the side menu, on wide screens, and at the top on phones. */
  account?: { label: string; name: string; link: LinkElement; items: MenuItem[]; active: boolean };
  /** Something that whoever reads has to know, on every page. */
  banner?: ReactNode;
  /** Above the page, on wide screens. */
  toolbar?: ReactNode;
  /** The bar with the logo on phones. Pages with a title of their own go without it. */
  showTop?: boolean;
  /** In that bar, before the button of the mode. */
  topTools?: ReactNode;
  /** The mode in use, and what the button that changes it says. */
  mode: "light" | "dark";
  modeLabel: string;
  onToggleMode: () => void;
  children: ReactNode;
};

/** Side menu on wide screens, a narrow one on medium ones, and bars on phones. */
export function AppShell(props: AppShellProps) {
  const { appName, logo, navLabel, sections, compactSections = sections, lists, account, toolbar } = props;
  const { showTop = true, topTools, banner, mode, modeLabel, onToggleMode, children } = props;
  const ModeIcon = mode === "dark" ? Sun : Moon;
  const items = (list: Section[], itemClass: string | undefined) =>
    list.map((section) => (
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
      {showTop && (
        <header className={styles.top}>
          <span className={styles.logo} role="img" aria-label={appName}>
            {logo}
          </span>
          <span className={styles.topTools}>
            {topTools}
            <IconButton label={modeLabel} onClick={onToggleMode}>
              <ModeIcon size="1.25rem" aria-hidden />
            </IconButton>
            {account && iconLink(account.link, account.label, <Avatar name={account.name} />)}
          </span>
        </header>
      )}
      <div className={styles.side}>
        {/* The title of every page already says the name. */}
        <span className={styles.logo} aria-hidden>
          {logo}
        </span>
        <nav className={styles.wide} aria-label={navLabel}>
          <ul className={styles.items}>{items(sections, styles.item)}</ul>
          {lists && (
            <div className={styles.lists}>
              {cloneElement(lists.link, { className: styles.listsTitle, children: lists.title })}
              <ul>
                {lists.items.map((list) => (
                  <li key={list.id}>
                    {cloneElement(list.link, {
                      className: cx(styles.list, list.active && styles.active),
                      "aria-current": list.active ? "page" : undefined,
                      children: (
                        <>
                          <span>{list.name}</span>
                          <span className={styles.count}>{list.count}</span>
                        </>
                      ),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </nav>
        <nav className={styles.narrow} aria-label={navLabel}>
          <ul className={styles.items}>{items(compactSections, styles.item)}</ul>
        </nav>
        <div className={styles.foot}>
          <button type="button" className={styles.item} onClick={onToggleMode} title={modeLabel}>
            <ModeIcon size="1.25rem" aria-hidden />
            <span className={styles.label}>{modeLabel}</span>
          </button>
          {account && (
            <span className={styles.account}>
              <Menu className={cx(styles.item, account.active && styles.active)} items={account.items}>
                <Avatar size="sm" name={account.name} />
                <span className={styles.label}>{account.label}</span>
              </Menu>
            </span>
          )}
        </div>
      </div>
      <div className={styles.page}>
        <div className={styles.banner} role="status">
          {banner}
        </div>
        {toolbar && <header className={styles.toolbar}>{toolbar}</header>}
        <main className={cx(styles.main, !showTop && styles.bare)}>{children}</main>
      </div>
      {/* One destination is no menu: the page you are on. */}
      {compactSections.length > 1 && (
        <nav className={styles.bottom} aria-label={navLabel}>
          <ul>{items(compactSections, styles.tab)}</ul>
        </nav>
      )}
    </div>
  );
}
