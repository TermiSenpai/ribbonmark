import type { Role, SessionState } from "@app/api-contract";

/** Adding, writing and throwing away works. */
export const canEdit = (role: Role) => role === "editor" || role === "admin";
export const canAdminister = (role: Role) => role === "admin";

const isAt = (path: string, ...places: string[]) =>
  places.some((place) => path === place || path.startsWith(`${place}/`));

type Place = { to: "/" | "/setup" } | { to: "/login"; search?: { to: string } };

/**
 * Where to go instead of the page that was asked for, if it is not for whoever asks. The server refuses what
 * is not theirs anyway: this only saves them from seeing an error.
 */
export function placeFor(session: SessionState, path: string, href: string): Place | null {
  switch (session.state) {
    case "setup":
      return isAt(path, "/setup") ? null : { to: "/setup" };
    case "signedOut":
      if (isAt(path, "/login", "/invitation")) return null;
      return isAt(path, "/setup") || href === "/" ? { to: "/login" } : { to: "/login", search: { to: href } };
    case "signedIn": {
      const { role } = session.account;
      const isRefused =
        isAt(path, "/login") ||
        (isAt(path, "/create", "/write", "/trash") && !canEdit(role)) ||
        (isAt(path, "/admin", "/setup", "/create/folder") && !canAdminister(role));
      return isRefused ? { to: "/" } : null;
    }
  }
}
