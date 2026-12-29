import type { Notice } from "@app/api-contract";

/** The ones of `notices` in the translations. The worker of the browser has them inside. */
export type NoticeTexts = Record<string, string>;
export type ShownNotice = { title: string; body: string; tag: string; url: string };

/** What the server says, in words, and where it leads. */
export function noticeOf(notice: Notice, texts: NoticeTexts, language: string): ShownNotice {
  const say = (key: string, values: Record<string, string | number> = {}) =>
    (texts[key] ?? "").replaceAll(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ""));
  const count = (key: string, amount: number) =>
    // The languages that are not complete borrow from others, with fewer plurals.
    say(pluralOf(key, amount), { count: amount });
  const pluralOf = (key: string, amount: number) => {
    const exact = `${key}_${new Intl.PluralRules(language).select(amount)}`;
    return exact in texts ? exact : `${key}_other`;
  };
  const { type: tag } = notice;

  switch (notice.type) {
    case "welcome":
      return { title: say("welcome"), body: say("welcomeText"), tag, url: "/settings/notices" };
    case "download":
      return { title: say("download"), body: notice.title, tag, url: `/works/${notice.workId}` };
    case "import": {
      const body = notice.name ? say("importText", { name: notice.name }) : say("importNoName");
      return { title: say("import"), body, tag, url: `/create/import/${notice.importId}` };
    }
    case "reminder": {
      const { reading } = notice;
      return {
        title: say("reminder"),
        body: reading ? say("reminderText", reading) : say("reminderNothing"),
        tag,
        url: reading ? `/read/${reading.chapterId}` : "/library",
      };
    }
    case "chapters": {
      const { chapters, works, first } = notice;
      const [work] = first;
      if (works === 1 && work) {
        const body = chapters === 1 ? say("chapter", { number: work.number }) : count("chapters", chapters);
        return {
          title: work.title,
          body,
          tag,
          url: chapters === 1 ? `/read/${work.chapterId}` : `/works/${work.workId}`,
        };
      }
      const names = first.map(({ title }) => title);
      const others = works > names.length ? [count("others", works - names.length)] : [];
      const body = new Intl.ListFormat(language).format([...names, ...others]);
      return { title: count("chapters", chapters), body, tag, url: "/updates" };
    }
  }
}
