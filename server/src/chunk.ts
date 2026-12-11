const MAX = 1200;

const isTableLine = (l: string) => (l.match(/ \| /g)?.length ?? 0) >= 1;

function splitBlock(block: string): string[] {
  if (block.length <= MAX) return [block];
  const lines = block.split("\n");
  const header = isTableLine(lines[0]) ? lines[0] : null;
  const parts: string[] = [];
  let cur: string[] = [];
  let len = 0;
  for (const l of lines) {
    if (len + l.length > MAX && cur.length) {
      parts.push(cur.join("\n"));
      cur = header && l !== header ? [header] : [];
      len = cur.join("\n").length;
    }
    if (l.length > MAX) {
      for (let i = 0; i < l.length; i += MAX) { cur.push(l.slice(i, i + MAX)); parts.push(cur.join("\n")); cur = []; len = 0; }
      continue;
    }
    cur.push(l); len += l.length + 1;
  }
  if (cur.length) parts.push(cur.join("\n"));
  return parts;
}

export function chunkPage(text: string): string[] {
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).flatMap(splitBlock);
  const chunks: string[] = [];
  let cur = "";
  for (const b of blocks) {
    if (cur && cur.length + b.length + 2 > MAX) { chunks.push(cur); cur = ""; }
    cur += (cur ? "\n\n" : "") + b;
  }
  if (cur) chunks.push(cur);
  return chunks;
}
