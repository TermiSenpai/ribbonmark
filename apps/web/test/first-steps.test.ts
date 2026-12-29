import { expect, test } from "vitest";
import { stepBefore, stepFor } from "../src/account/first-steps.ts";

test("without an account there are only the welcome and the account", () => {
  expect(stepFor("setup", undefined)).toBe("welcome");
  expect(stepFor("setup", "account")).toBe("account");
  // The rest needs somebody who administers.
  expect(stepFor("setup", "backups")).toBe("welcome");
});

test("with the account made it goes on from where it was", () => {
  expect(stepFor("signedIn", "works")).toBe("works");
  expect(stepFor("signedIn", "ready")).toBe("ready");
});

test("whoever has an account does not begin again", () => {
  expect(stepFor("signedIn", undefined)).toBeNull();
  expect(stepFor("signedIn", "welcome")).toBeNull();
  expect(stepFor("signedIn", "account")).toBeNull();
  expect(stepFor("signedIn", "nothing")).toBeNull();
});

test("it goes back except over the account, which is already made", () => {
  expect(stepBefore("account")).toBe("welcome");
  expect(stepBefore("works")).toBeNull();
  expect(stepBefore("devices")).toBe("works");
  expect(stepBefore("ready")).toBe("backups");
});
