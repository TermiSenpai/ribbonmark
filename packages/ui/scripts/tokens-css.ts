import tokens from "../../../design/tokens.json" with { type: "json" };

const rem = (px: number) => `${px / 16}rem`;
const upper = (text: string) => text.toUpperCase();
const both = ({ light, dark }: { light: string; dark: string }) =>
  light === dark ? upper(light) : `light-dark(${upper(light)}, ${upper(dark)})`;

/** CSS variables for design/tokens.json. */
export function tokensCss(): string {
  const root: string[] = [];
  for (const [name, value] of Object.entries(tokens.color)) root.push(`--color-${name}: ${both(value)};`);
  root.push(`--font-ui: "${tokens.font.ui} Variable", system-ui, sans-serif;`);
  root.push(`--font-read: "${tokens.font.read} Variable", Georgia, serif;`);
  root.push(`--font-dyslexia: "${tokens.font.dyslexia}", system-ui, sans-serif;`);
  const scales = { type: tokens.type, space: tokens.space, control: tokens.control, page: tokens.page };
  for (const [scale, values] of Object.entries(scales)) {
    for (const [name, px] of Object.entries(values)) root.push(`--${scale}-${name}: ${rem(px)};`);
  }
  for (const [name, px] of Object.entries(tokens.radius)) root.push(`--radius-${name}: ${rem(px)};`);

  const rules = [rule(":root", root)];
  const { night, paper } = tokens.reader;
  const automatic = (["surface", "raised", "border", "text", "muted", "link"] as const).map(
    (name) => `--reader-${name}: light-dark(${paper[name]}, ${night[name]});`,
  );
  rules.push(rule('[data-reader-theme="auto"]', automatic));
  for (const [name, { marks, ...colors }] of Object.entries(tokens.reader)) {
    const lines = Object.entries(colors).map(([key, value]) => `--reader-${key}: ${value};`);
    // The marks and everything drawn over the page follow the reader theme, not the app mode.
    rules.push(rule(`[data-reader-theme="${name}"]`, [`color-scheme: ${marks};`, ...lines]));
  }
  const strong = (group: "color" | "reader") =>
    Object.entries(tokens.strong[group]).map(([name, value]) => `--${group}-${name}: ${both(value)};`);
  rules.push(rule('html[data-contrast="more"]', strong("color")));
  rules.push(rule('html[data-contrast="more"][data-reader-theme]', strong("reader")));
  return `/* Generated from design/tokens.json by "pnpm tokens". Do not edit. */\n${rules.join("\n")}`;
}

const rule = (selector: string, lines: string[]) =>
  `${selector} {\n${lines.map((line) => `  ${line}\n`).join("")}}\n`;
