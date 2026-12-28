type Entry = { title: string; page: number; inside?: Entry[] };
type PdfFile = {
  title?: string;
  author?: string;
  /** Lines of each page. */
  pages: string[][];
  outline?: Entry[];
  /** Points of every page: wide and high. */
  size?: [number, number];
};

/** A small PDF, for the tests. */
export function pdf({ title, author, pages, outline = [], size = [300, 400] }: PdfFile): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body);
  const written = (text: string) => `<feff${Buffer.from(text, "utf16le").swap16().toString("hex")}>`;
  const [catalog, tree, font, info] = [1, 2, 3, 4];
  const pageAt = (index: number) => 5 + index * 2;
  add("");
  add(
    `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, index) => `${pageAt(index)} 0 R`).join(" ")}]>>`,
  );
  add("<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>");
  add(
    `<<${title === undefined ? "" : `/Title${written(title)}`}${author === undefined ? "" : `/Author${written(author)}`}>>`,
  );
  for (const [index, lines] of pages.entries()) {
    const text = lines.map((line) => `(${line.replace(/[\\()]/g, "\\$&")}) Tj T*`).join("\n");
    const drawing = `BT /F1 12 Tf 14 TL 20 ${size[1] - 40} Td\n${text}\nET`;
    add(
      `<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${size.join(" ")}]/Contents ${pageAt(index) + 1} 0 R/Resources<</Font<</F1 ${font} 0 R>>>>>>`,
    );
    add(`<</Length ${Buffer.byteLength(drawing, "latin1")}>>stream\n${drawing}\nendstream`);
  }
  const addEntries = (entries: Entry[], parent: number): [number, number] => {
    const own = entries.map(() => add("") as number);
    for (const [index, entry] of entries.entries()) {
      const children = entry.inside ? addEntries(entry.inside, own[index]!) : null;
      const [previous, next] = [own[index - 1], own[index + 1]];
      objects[own[index]! - 1] =
        `<</Title${written(entry.title)}/Parent ${parent} 0 R/Dest[${pageAt(entry.page)} 0 R/Fit]` +
        `${previous ? `/Prev ${previous} 0 R` : ""}${next ? `/Next ${next} 0 R` : ""}` +
        `${children ? `/First ${children[0]} 0 R/Last ${children[1]} 0 R/Count 1` : ""}>>`;
    }
    return [own[0]!, own.at(-1)!];
  };
  let contents = "";
  if (outline.length > 0) {
    const root = add("") as number;
    const [first, last] = addEntries(outline, root);
    objects[root - 1] = `<</Type/Outlines/First ${first} 0 R/Last ${last} 0 R/Count ${outline.length}>>`;
    contents = `/Outlines ${root} 0 R`;
  }
  objects[catalog - 1] = `<</Type/Catalog/Pages ${tree} 0 R${contents}>>`;

  let file = "%PDF-1.7\n";
  const places = objects.map((body, index) => {
    const place = file.length;
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return place;
  });
  const start = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("");
  file += `trailer\n<</Size ${objects.length + 1}/Root ${catalog} 0 R/Info ${info} 0 R>>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(file, "latin1");
}

/** A page without anything, that opens with the password «clave». */
export const protectedPdf = Buffer.from(
  `JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPDZkN2RhY2NiY2Q+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKPj4KL01lZGlhQm94IFsgMC4wIDAuMCAxMDAgMTUwIF0KL1BhcmVudCAyIDAgUgo+PgplbmRvYmoKNSAwIG9iago8PAovViAyCi9SIDMKL0xlbmd0aCAxMjgKL1AgNDI5NDk2NzI5MgovRmlsdGVyIC9TdGFuZGFyZAovTyA8YmMzYjYxMTUzMGIwZDU2ZDM4ZjRmY2M4NjJjZTg2MmQ0M2U3YWZjYzhiMzQ2Yzc4ZWQxYzQwYmMwMjNlNzQ3Mz4KL1UgPGQxNWQwMGIxNzhlNDZiNDlhN2U4ZDg2MDczNTM5M2VjMjhiZjRlNWU0ZTc1OGE0MTY0MDA0ZTU2ZmZmYTAxMDg+Cj4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA1OSAwMDAwMCBuIAowMDAwMDAwMTE4IDAwMDAwIG4gCjAwMDAwMDAxNjcgMDAwMDAgbiAKMDAwMDAwMDI2MSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDYKL1Jvb3QgMyAwIFIKL0luZm8gMSAwIFIKL0lEIFsgPDYxNjI2MjMzMzMzMTMxNjUzMzYxMzY2NTM0NjY2NTY0NjMzNTMzNjEzODM2NjMzNzM3NjY2NjMyNjM2MTYyMzQ+IDw2MTYyNjIzMzMzMzEzMTY1MzM2MTM2NjUzNDY2NjU2NDYzMzUzMzYxMzgzNjYzMzczNzY2NjYzMjYzNjE2MjM0PiBdCi9FbmNyeXB0IDUgMCBSCj4+CnN0YXJ0eHJlZgo0NzYKJSVFT0YK`,
  "base64",
);
