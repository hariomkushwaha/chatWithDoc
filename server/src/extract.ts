import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const MAX_PAGES = 400;

type Item = { str: string; x: number; y: number; w: number; h: number };

function pageToText(items: Item[]): string {
  const its = items.filter((i) => i.str.trim() !== "");
  if (!its.length) return "";
  its.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Item[][] = [];
  for (const it of its) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].y - it.y) <= Math.max(2, it.h * 0.4)) last.push(it);
    else lines.push([it]);
  }
  const out: string[] = [];
  let prevY: number | null = null;
  let prevH = 10;
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let s = "";
    let prevEnd: number | null = null;
    for (const it of line) {
      if (prevEnd !== null) {
        const gap = it.x - prevEnd;
        s += gap > Math.max(10, it.h * 1.2) ? " | " : gap > 1 ? " " : "";
      }
      s += it.str;
      prevEnd = it.x + it.w;
    }
    const y = line[0].y;
    const h = Math.max(...line.map((l) => l.h), 1);
    if (prevY !== null && prevY - y > Math.max(prevH, h) * 1.9) out.push("");
    out.push(s.trim());
    prevY = y;
    prevH = h;
  }
  return out.join("\n");
}

export async function extractPages(buf: Buffer): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false }).promise;
  if (doc.numPages > MAX_PAGES) throw new Error(`PDF has ${doc.numPages} pages; limit is ${MAX_PAGES}.`);
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items: Item[] = (tc.items as any[]).filter((i) => "str" in i).map((i) => ({
      str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || Math.abs(i.transform[3]),
    }));
    const text = pageToText(items);
    pages.push(text);
  }
  return pages;
}
