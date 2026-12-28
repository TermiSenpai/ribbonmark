import type { Element } from "domhandler";

/** The only styles that matter: those that say something about the text. */
export type TextStyle = {
  italic?: boolean;
  bold?: boolean;
  underline?: boolean;
  strike?: boolean;
  superscript?: boolean;
  hidden?: boolean;
};

type Rule = { tag: string; classes: string[]; style: TextStyle };

/** Reads the rules of one tag, one class or both. Those are the ones that books use for their italics. */
export class StyleSheet {
  private readonly rules: Rule[] = [];

  add(css: string) {
    // Rules inside others, such as those of @media, are for other screens and for paper.
    let depth = 0;
    let start = 0;
    let selector = "";
    const source = css.slice(0, 1_000_000).replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "");
    for (let index = 0; index < source.length; index++) {
      const character = source[index];
      if (character === "{") {
        if (depth++ === 0) {
          selector = source.slice(start, index);
          start = index + 1;
        }
      } else if (character === "}" && depth > 0) {
        if (--depth > 0) continue;
        if (!selector.trim().startsWith("@")) this.addRule(selector, source.slice(start, index));
        start = index + 1;
      } else if (character === ";" && depth === 0) start = index + 1;
    }
  }

  private addRule(selectors: string, declarations: string) {
    const style = parseDeclarations(declarations);
    if (Object.keys(style).length === 0) return;
    for (const selector of selectors.split(",")) {
      const match = /^\s*([a-z][a-z0-9]*)?((?:\.[\w-]+)*)\s*$/i.exec(selector);
      const [, tag = "", classes = ""] = match ?? [];
      if (!tag && !classes) continue;
      this.rules.push({ tag: tag.toLowerCase(), classes: classes.split(".").filter(Boolean), style });
    }
  }

  of(element: Element): TextStyle {
    const { class: names = "", style = "" } = element.attribs;
    const own = names.split(/\s+/);
    const matching = this.rules
      .filter(
        ({ tag, classes }) => (!tag || tag === element.name) && classes.every((name) => own.includes(name)),
      )
      .sort((a, b) => a.classes.length - b.classes.length);
    return Object.assign({}, ...matching.map((rule) => rule.style), style ? parseDeclarations(style) : {});
  }
}

function parseDeclarations(source: string): TextStyle {
  const style: TextStyle = {};
  for (const declaration of source.split(";")) {
    const [name = "", ...rest] = declaration.split(":");
    const value = rest.join(":").replace("!important", "").trim().toLowerCase();
    switch (name.trim().toLowerCase()) {
      case "font-style":
        style.italic = value === "italic" || value.startsWith("oblique");
        break;
      case "font-weight":
        style.bold = value === "bold" || value === "bolder" || Number(value) >= 600;
        break;
      case "text-decoration":
      case "text-decoration-line":
        style.underline = value.includes("underline");
        style.strike = value.includes("line-through");
        break;
      case "vertical-align":
        style.superscript = value === "super";
        break;
      case "display":
        style.hidden = value === "none";
        break;
    }
  }
  return style;
}
