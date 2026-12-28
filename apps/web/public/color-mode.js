// Same key and attribute as src/color-mode.ts.
try {
  const mode = localStorage.getItem("color-mode");
  if (mode === "light" || mode === "dark") document.documentElement.dataset.mode = mode;
} catch {
  // Without storage the system mode is used.
}
