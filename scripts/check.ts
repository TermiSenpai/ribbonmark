/** Every check, at the same time. Prints only what fails. */
import { readdirSync } from "node:fs";
import { root, run } from "./processes.ts";

const projects = ["apps", "packages"].flatMap((folder) =>
  readdirSync(`${root}/${folder}`).map((name) => `${folder}/${name}`),
);
const typescript = "node_modules/typescript/bin/tsc";

const checks = [
  ...projects.map((project) => ({ name: `types: ${project}`, args: [typescript, "-p", project] })),
  { name: "types: extensions", args: [typescript, "-p", "extensions"] },
  { name: "types: scripts", args: [typescript, "-p", "scripts"] },
  { name: "lint", args: ["node_modules/@biomejs/biome/bin/biome", "check", "."] },
  { name: "styles", args: ["node_modules/stylelint/bin/stylelint.mjs", "{apps,packages}/*/src/**/*.css"] },
  {
    name: "boundaries",
    args: [
      "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs",
      "apps",
      "packages",
      "--config",
      ".dependency-cruiser.cjs",
    ],
  },
  { name: "tests", args: ["node_modules/vitest/vitest.mjs", "run"] },
];

const results = await Promise.all(
  checks.map(async (check) => ({ ...check, ...(await run(check, { quiet: true }).done) })),
);
for (const { name, code, output } of results) {
  console.log(`${code === 0 ? "ok  " : "FAIL"} ${name}`);
  if (code !== 0) console.log(output);
}
process.exitCode = results.some(({ code }) => code !== 0) ? 1 : 0;
