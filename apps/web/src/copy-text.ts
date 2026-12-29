/** The clipboard of the browser asks for a secure page; the old way works in the rest. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Behind an open dialog nothing can be chosen.
    const place = document.querySelector("dialog:modal") ?? document.body;
    const field = place.appendChild(document.createElement("textarea"));
    field.value = text;
    field.select();
    const isCopied = document.execCommand("copy");
    field.remove();
    return isCopied;
  }
}
