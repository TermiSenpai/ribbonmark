import { expect, test } from "vitest";
import { isLookupAddress, lookupUrl } from "../src/reading/lookup.ts";

test("the words go in their place in the address", () => {
  expect(lookupUrl("https://example.org/w/{text}", " sal & luz ")).toBe(
    "https://example.org/w/sal%20%26%20luz",
  );
  expect(lookupUrl("https://example.org/?q={text}&to=es", "$& y $1")).toBe(
    "https://example.org/?q=%24%26%20y%20%241&to=es",
  );
});

test("a long passage is cut between letters, not inside one", () => {
  const url = lookupUrl("https://example.org/?q={text}", "😀".repeat(3000));
  expect(url.length).toBeLessThan(8000);
  expect(() => decodeURIComponent(url)).not.toThrow();
});

test("only takes addresses of the web with a place for the text", () => {
  expect(isLookupAddress("https://example.org/{text}")).toBe(true);
  expect(isLookupAddress("http://192.168.1.4:8080/?q={text}")).toBe(true);
  for (const address of [
    "",
    "https://example.org/",
    "javascript:alert('{text}')",
    "example.org/{text}",
    "https://{text}",
    "https://{text}.example.org/",
    "https://exa mple.org/{text}",
  ])
    expect(isLookupAddress(address), address).toBe(false);
});
