import type { ServerEvent, Task } from "@app/api-contract";
import { spanish } from "@app/i18n/testing";
import { expect, test } from "vitest";
import {
  daysLeft,
  eventDays,
  eventText,
  hourOptions,
  invitationLink,
  isOnlyHere,
  librariesText,
  libraryName,
  momentText,
  taskText,
} from "../src/connectors/admin.ts";

const { t } = spanish();
const now = new Date("2026-12-28T12:00:00");

test("the first library has the name of the app's language until it gets one", () => {
  expect(libraryName({ name: "" }, t)).toBe("Biblioteca");
  expect(libraryName({ name: "Cómics" }, t)).toBe("Cómics");
});

test("which libraries somebody sees", () => {
  const libraries = [
    { id: "a", name: "Novelas" },
    { id: "b", name: "Cómics" },
  ];
  const text = (role: "admin" | "reader", ids: string[]) =>
    librariesText({ role, libraryIds: ids }, libraries, "es", t);
  expect(text("admin", [])).toBe("Todas las bibliotecas");
  expect(text("reader", ["a", "b"])).toBe("Todas las bibliotecas");
  expect(text("reader", ["b"])).toBe("Cómics");
  expect(text("reader", ["gone"])).toBe("Ninguna biblioteca");
  expect(
    librariesText({ role: "reader", libraryIds: ["a", "b"] }, [...libraries, { id: "c", name: "" }], "es", t),
  ).toBe("Novelas y Cómics");
});

test("a moment is said by its day and its hour", () => {
  const at = (time: string) => momentText(new Date(time), "es", t, now);
  expect(at("2026-12-28T04:05:00")).toBe("Hoy, 4:05");
  expect(at("2026-12-27T23:00:00")).toBe("Ayer, 23:00");
  expect(at("2025-12-01T04:00:00")).toBe("1 de diciembre de 2025, 4:00");
});

const task = (fields: Partial<Task>): Task => ({
  kind: "trash",
  state: "done",
  amount: 0,
  error: null,
  startedAt: "2026-12-28T10:00:00.000Z",
  finishedAt: new Date(now.getTime() - 20 * 60_000).toISOString(),
  ...fields,
});

test("a task says what it did, or why it could not", () => {
  const said = (fields: Partial<Task>) => taskText(task(fields), "es", t, now);
  expect(said({})).toBe("Nada que eliminar, hace 20 min");
  expect(said({ amount: 3 })).toBe("3 elementos eliminados, hace 20 min");
  expect(said({ kind: "folders" })).toBe("Sin cambios, hace 20 min");
  expect(said({ kind: "backup", amount: 1_900_000_000 })).toBe("1,9\u00a0GB, hace 20 min");
  expect(said({ state: "running", finishedAt: null })).toBe("En marcha");
  expect(said({ kind: "folders", state: "failed", amount: null, error: "folder.notFound" })).toBe(
    "No se encuentra alguna carpeta. Hace 20 min",
  );
});

test("what has happened is told with its details", () => {
  const event = (fields: Partial<ServerEvent>) =>
    eventText(
      {
        id: 1,
        at: now.toISOString(),
        level: "info",
        code: "server.started",
        amount: null,
        detail: null,
        ...fields,
      },
      "es",
      t,
    );
  expect(event({})).toBe("Servidor en marcha");
  expect(event({ code: "account.signedIn", detail: "Marina" })).toBe("Ha entrado Marina");
  expect(event({ code: "backup.made", detail: "2026-12-28", amount: 2_000_000 })).toBe(
    "Copia de seguridad del 28 de diciembre de 2026, 2\u00a0MB",
  );
  expect(event({ code: "media.cleaned", amount: 4 })).toBe("Archivos sin usar borrados: 4");
});

test("the hours of the daily copy", () => {
  const options = hourOptions("es", t);
  expect(options).toHaveLength(24);
  expect(options[4]).toEqual({ value: "4", label: "Cada día, 4:00" });
});

test("what has happened goes by days", () => {
  const event = (id: number, at: string): ServerEvent => ({
    id,
    at: new Date(at).toISOString(),
    level: "info",
    code: "server.started",
    amount: null,
    detail: null,
  });
  const days = eventDays(
    [event(3, "2026-12-28T09:00:00"), event(2, "2026-12-28T04:00:00"), event(1, "2026-12-27T23:59:00")],
    "es",
    t,
    now,
  );
  expect(days.map(({ title, events }) => [title, events.map(({ id }) => id)])).toEqual([
    ["Hoy", [3, 2]],
    ["Ayer", [1]],
  ]);
});

test("a link for another device does not lead to that same device", () => {
  const open = { open: true, fixed: false, addresses: ["http://192.168.1.20:4300"] };
  const closed = { ...open, open: false };
  const here = new URL("http://localhost:4300/admin/people");
  expect(invitationLink("abc", here, open)).toBe("http://192.168.1.20:4300/invitation/abc");
  expect(invitationLink("abc", here, closed)).toBe("http://localhost:4300/invitation/abc");
  const outside = new URL("https://leer.example/admin/people");
  expect(invitationLink("abc", outside, open)).toBe("https://leer.example/invitation/abc");
  expect(isOnlyHere(new URL(invitationLink("abc", here, closed)))).toBe(true);
  expect(isOnlyHere(new URL(invitationLink("abc", here, open)))).toBe(false);
});

test("the days that an invitation has left", () => {
  expect(daysLeft("2027-01-04T12:00:00.000Z", new Date("2026-12-28T12:00:01.000Z"))).toBe(7);
  expect(daysLeft("2026-12-28T13:00:00.000Z", new Date("2026-12-28T12:00:00.000Z"))).toBe(1);
});
