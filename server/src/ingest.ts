import { pool } from "./db";
import { extractPages } from "./extract";
import { chunkPage } from "./chunk";
import { embed, vec } from "./embed";

export async function ingest(docId: string, userId: string, name: string, buf: Buffer) {
  try {
    const pages = await extractPages(buf);
    const rows: { page: number; idx: number; content: string }[] = [];
    let idx = 0;
    pages.forEach((t, i) => chunkPage(t).forEach((c) => rows.push({ page: i + 1, idx: idx++, content: c })));
    if (!rows.length) throw new Error("No extractable text found. This looks like a scanned/image-only PDF, which this free version cannot read (no OCR).");
    const vecs = await embed(rows.map((r) => `${name} (page ${r.page})\n${r.content}`), "passage");

    const c = await pool.connect();
    try {
      await c.query("begin");
      for (let i = 0; i < rows.length; i++) {
        await c.query(
          "insert into chunks(user_id,document_id,page,idx,content,embedding) values($1,$2,$3,$4,$5,$6::vector)",
          [userId, docId, rows[i].page, rows[i].idx, rows[i].content, vec(vecs[i])]
        );
      }
      // New version complete: atomically hard-delete older versions of the same file.
      await c.query("delete from documents where user_id=$1 and name=$2 and id<>$3", [userId, name, docId]);
      await c.query("update documents set status='ready', pages=$2 where id=$1", [docId, pages.length]);
      await c.query("commit");
    } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  } catch (e: any) {
    await pool.query("update documents set status='failed', error=$2 where id=$1", [docId, String(e.message ?? e).slice(0, 300)]);
  }
}
