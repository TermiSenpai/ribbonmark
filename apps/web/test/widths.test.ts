import { imageWidths } from "@app/api-contract";
import { savedWidths } from "@app/offline";
import { expect, test } from "vitest";

test("the service worker looks for the widths that the server makes", () => {
  expect(savedWidths).toEqual(imageWidths);
});
