import { expect, test } from "vitest";
import { placeFor } from "../src/account/entrance.ts";
import { PersonalStorage } from "../src/account/personal-storage.ts";
import { memoryStorage } from "./helpers.ts";

test("each person only finds on the device what is theirs", () => {
  const device = memoryStorage();
  device.setItem("look", "dark");
  const one = new PersonalStorage(device);
  one.open("one");
  one.setItem("draft:a", "mine");
  const other = new PersonalStorage(device);
  other.open("other");
  expect(other.length).toBe(0);
  expect(other.getItem("draft:a")).toBeNull();
  other.setItem("draft:a", "theirs");
  expect(one.getItem("draft:a")).toBe("mine");
  expect([one.length, one.key(0), one.key(1)]).toEqual([1, "draft:a", null]);
  other.clear();
  expect(one.getItem("draft:a")).toBe("mine");
  one.removeItem("draft:a");
  expect(one.length).toBe(0);
  expect(device.getItem("look")).toBe("dark");
});

test("until somebody comes in, nothing is read or written", () => {
  const device = memoryStorage();
  device.setItem("draft:a", "from before");
  const nobody = new PersonalStorage(device);
  expect([nobody.length, nobody.key(0), nobody.getItem("draft:a")]).toEqual([0, null, null]);
  expect(() => nobody.setItem("draft:b", "text")).toThrow();
  nobody.removeItem("draft:a");
  nobody.clear();
  expect(device.length).toBe(1);
});

test("what was left before there were accounts is for the first person", () => {
  const device = memoryStorage();
  for (const key of ["position:c", "session:s", "note:n", "draft:d", "look"]) device.setItem(key, key);
  const first = new PersonalStorage(device);
  first.open("first");
  expect(first.length).toBe(4);
  expect(first.getItem("note:n")).toBe("note:n");
  expect(device.getItem("note:n")).toBeNull();
  const second = new PersonalStorage(device);
  second.open("second");
  expect(second.length).toBe(0);
});

test("keys that another page of the app wrote are also seen", () => {
  const device = memoryStorage();
  const here = new PersonalStorage(device);
  const there = new PersonalStorage(device);
  here.open("one");
  there.open("one");
  expect(here.length).toBe(0);
  there.setItem("note:n", "1");
  expect([here.length, here.key(0)]).toEqual([1, "note:n"]);
});

const account = { id: "a", name: "Marina", role: "reader" as const };

test("the app sends each one to where they can be", () => {
  const setup = { state: "setup", needsCode: false } as const;
  const signedOut = { state: "signedOut" } as const;
  const signedIn = { state: "signedIn", account } as const;
  const admin = { state: "signedIn", account: { ...account, role: "admin" } } as const;

  expect(placeFor(setup, "/", "/")).toEqual({ to: "/setup" });
  expect(placeFor(setup, "/setup", "/setup")).toBeNull();
  expect(placeFor(setup, "/invitation/x", "/invitation/x")).toEqual({ to: "/setup" });
  expect(placeFor(signedOut, "/", "/")).toEqual({ to: "/login" });
  expect(placeFor(signedOut, "/setup", "/setup")).toEqual({ to: "/login" });
  expect(placeFor(signedOut, "/read/c", "/read/c?at=note")).toEqual({
    to: "/login",
    search: { to: "/read/c?at=note" },
  });
  expect(placeFor(signedOut, "/login", "/login?to=x")).toBeNull();
  expect(placeFor(signedOut, "/invitation/x", "/invitation/x")).toBeNull();

  expect(placeFor(signedIn, "/library", "/library")).toBeNull();
  expect(placeFor(signedIn, "/login", "/login")).toEqual({ to: "/" });
  // Another person can use the same device.
  expect(placeFor(signedIn, "/invitation/x", "/invitation/x")).toBeNull();
  for (const path of [
    "/create",
    "/create/folder",
    "/write/w/c",
    "/trash",
    "/admin",
    "/admin/people",
    "/setup",
  ])
    expect(placeFor(signedIn, path, path), path).toEqual({ to: "/" });
  const editor = { state: "signedIn", account: { ...account, role: "editor" } } as const;
  expect(placeFor(editor, "/write/w/c", "/write/w/c")).toBeNull();
  expect(placeFor(editor, "/create/import", "/create/import")).toBeNull();
  expect(placeFor(editor, "/create/folder", "/create/folder")).toEqual({ to: "/" });
  expect(placeFor(editor, "/admin", "/admin")).toEqual({ to: "/" });
  expect(placeFor(admin, "/admin/people", "/admin/people")).toBeNull();
  // The rest of the first steps are given with the account already made.
  expect(placeFor(admin, "/setup", "/setup")).toBeNull();
});
