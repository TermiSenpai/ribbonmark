// What src/look.ts kept the last time. It is put on before the first paint, so that nothing changes in view.
try {
  const { marks, scale } = JSON.parse(localStorage.getItem("look") ?? "{}");
  Object.assign(document.documentElement.dataset, marks);
  const fits = Math.min(scale ?? 1, Math.max(1, window.innerWidth / 320));
  if (fits !== 1) document.documentElement.style.setProperty("--ui-scale", fits);
} catch {
  // Without storage it follows the device until the server answers.
}
