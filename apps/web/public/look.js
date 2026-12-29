// What src/look.ts kept the last time. It is put on before the first paint, so that nothing changes in view.
{
  const { dataset, style } = document.documentElement;
  const [short, long] = [screen.width, screen.height].sort((a, b) => a - b);
  const big = Math.min(long / 1920, short / 1080, innerWidth / 1440);
  if (big > 1) style.setProperty("--screen-scale", Math.floor(big * 16) / 16);
  try {
    const { marks, scale, language } = JSON.parse(localStorage.getItem("look") ?? "{}");
    if (language) document.documentElement.lang = language;
    Object.assign(dataset, marks);
    if (marks?.mode)
      for (const meta of document.querySelectorAll("meta[name=theme-color]"))
        meta.media = meta.dataset.of === marks.mode ? "all" : "not all";
    const fits = Math.min(scale ?? 1, Math.max(1, innerWidth / 320));
    if (fits !== 1) style.setProperty("--ui-scale", fits);
  } catch {
    // Without storage it follows the device until the server answers.
  }
}
