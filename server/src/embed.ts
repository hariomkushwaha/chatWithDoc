import { pipeline } from "@xenova/transformers";

let extractor: any;
// Multilingual, 384-dim, runs locally: no extra API key, document text never leaves the server for embedding.
async function get() {
  extractor ??= await pipeline("feature-extraction", "Xenova/multilingual-e5-small");
  return extractor;
}

export async function embed(texts: string[], kind: "query" | "passage"): Promise<number[][]> {
  const ex = await get();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const batch = texts.slice(i, i + 16).map((t) => `${kind}: ${t}`);
    const t = await ex(batch, { pooling: "mean", normalize: true });
    out.push(...(t.tolist() as number[][]));
  }
  return out;
}
export const vec = (v: number[]) => `[${v.join(",")}]`;
