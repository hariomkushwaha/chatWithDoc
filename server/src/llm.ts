// Any OpenAI-compatible chat API (Groq, Gemini, OpenRouter, Ollama...). Configure in server/.env.
const BASE = (process.env.LLM_BASE_URL ?? "https://api.groq.com/openai/v1").replace(/\/$/, "");
const KEY = process.env.LLM_API_KEY ?? "";
export const MODEL = process.env.LLM_MODEL ?? "llama-3.3-70b-versatile";
// Free tiers limit tokens per minute, so keep the context sent per question modest.
export const MAX_CTX_CHARS = Number(process.env.MAX_CONTEXT_CHARS ?? 10000);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function chatJson(system: string, messages: { role: "user" | "assistant"; content: string }[]): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(KEY ? { Authorization: `Bearer ${KEY}` } : {}) },
      body: JSON.stringify({
        model: MODEL, temperature: 0, max_tokens: 1200,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, ...messages],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (r.status === 429 && attempt < 3) { // free-tier rate limit: wait and retry
      const wait = Number(r.headers.get("retry-after")) || 8 * (attempt + 1);
      await sleep(Math.min(wait, 30) * 1000);
      continue;
    }
    if (!r.ok) throw new Error(`LLM error ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j: any = await r.json();
    return String(j.choices?.[0]?.message?.content ?? "");
  }
  throw new Error("LLM rate limit: please try again in a minute.");
}

export function checkLlm() {
  const local = /localhost|127\.0\.0\.1/.test(BASE);
  if (!KEY && !local) throw new Error("Set LLM_API_KEY in server/.env (free key: https://console.groq.com/keys)");
  console.log(`LLM: ${MODEL} via ${BASE}`);
}
