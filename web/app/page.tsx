"use client";
import { useEffect, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_API ?? "http://localhost:4000";
async function api(path: string, opts: RequestInit = {}) {
  const isForm = opts.body instanceof FormData;
  const r = await fetch(API + path, {
    credentials: "include", ...opts,
    headers: isForm ? undefined : { "Content-Type": "application/json" },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

type Doc = { id: string; name: string; version: number; status: string; error?: string; pages?: number };
type Cite = { n: number; document: string; page: number; quote: string };
type Msg = { role: "user" | "assistant"; content: string; citations?: Cite[]; refused?: boolean };

export default function Home() {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  useEffect(() => { api("/auth/me").then((u) => setEmail(u.email)).catch(() => setEmail(null)); }, []);
  if (email === undefined) return null;
  return email ? <App email={email} onOut={() => setEmail(null)} /> : <Auth onIn={setEmail} />;
}

function Auth({ onIn }: { onIn: (e: string) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [e, setE] = useState(""); const [p, setP] = useState(""); const [err, setErr] = useState("");
  async function go() {
    try { onIn((await api(`/auth/${mode}`, { method: "POST", body: JSON.stringify({ email: e, password: p }) })).email); }
    catch (x: any) { setErr(x.message); }
  }
  return (
    <main className="mx-auto mt-24 max-w-sm space-y-3 p-4">
      <h1 className="text-2xl font-semibold">Chat with your documents</h1>
      <input className="w-full rounded border p-2" placeholder="Email" value={e} onChange={(x) => setE(x.target.value)} />
      <input className="w-full rounded border p-2" type="password" placeholder="Password (8+ chars)" value={p}
        onChange={(x) => setP(x.target.value)} onKeyDown={(x) => x.key === "Enter" && go()} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button className="w-full rounded bg-black p-2 text-white" onClick={go}>{mode === "login" ? "Log in" : "Sign up"}</button>
      <button className="text-sm underline" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
        {mode === "login" ? "Need an account? Sign up" : "Have an account? Log in"}
      </button>
    </main>
  );
}

function App({ email, onOut }: { email: string; onOut: () => void }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const load = () => api("/documents").then(setDocs).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!docs.some((d) => d.status === "processing")) return;
    const t = setInterval(load, 2000); return () => clearInterval(t);
  }, [docs]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  async function up(files: FileList | null) {
    setErr("");
    for (const f of Array.from(files ?? [])) {
      const fd = new FormData(); fd.append("file", f);
      try { await api("/documents", { method: "POST", body: fd }); } catch (x: any) { setErr(`${f.name}: ${x.message}`); }
    }
    load(); if (file.current) file.current.value = "";
  }
  async function del(d: Doc) {
    if (!confirm(`Permanently delete "${d.name}"? This cannot be undone.`)) return;
    await api(`/documents/${d.id}`, { method: "DELETE" }); load();
  }
  async function ask() {
    const question = q.trim(); if (!question || busy) return;
    const history = msgs.map((m) => ({ role: m.role, content: m.content }));
    setMsgs((m) => [...m, { role: "user", content: question }]); setQ(""); setBusy(true);
    try {
      const r = await api("/chat", { method: "POST", body: JSON.stringify({ question, history }) });
      setMsgs((m) => [...m, { role: "assistant", content: r.answer, citations: r.citations, refused: r.refused }]);
    } catch (x: any) { setMsgs((m) => [...m, { role: "assistant", content: x.message, refused: true }]); }
    setBusy(false);
  }

  return (
    <div className="flex h-screen">
      <aside className="w-72 space-y-3 overflow-y-auto border-r p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="truncate">{email}</span>
          <button className="underline" onClick={async () => { await api("/auth/logout", { method: "POST" }); onOut(); }}>Log out</button>
        </div>
        <button className="w-full rounded bg-black p-2 text-white" onClick={() => file.current?.click()}>Upload PDFs</button>
        <input ref={file} type="file" accept="application/pdf" multiple hidden onChange={(e) => up(e.target.files)} />
        <p className="text-xs text-gray-500">Uploading a file with the same name replaces the old version.</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
        {docs.map((d) => (
          <div key={d.id} className="rounded border p-2 text-sm">
            <div className="truncate font-medium">{d.name}</div>
            <div className="text-xs text-gray-500">
              v{d.version} · {d.status === "ready" ? `${d.pages} pages` : d.status === "failed" ? `failed: ${d.error}` : "processing…"}
            </div>
            <button className="text-xs text-red-600 underline" onClick={() => del(d)}>Delete</button>
          </div>
        ))}
      </aside>
      <main className="flex flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {!msgs.length && <p className="text-gray-500">Upload documents, then ask a question. Answers always show their sources.</p>}
          {msgs.map((m, i) => (
            <div key={i} className={m.role === "user" ? "text-right" : ""}>
              <div className={`inline-block max-w-2xl whitespace-pre-wrap rounded-lg p-3 text-left ${
                m.role === "user" ? "bg-black text-white" : m.refused ? "bg-amber-50" : "bg-gray-100"}`}>
                {m.content}
              </div>
              {!!m.citations?.length && (
                <div className="mt-2 max-w-2xl space-y-1 text-xs text-gray-700">
                  {m.citations.map((c) => (
                    <details key={c.n} className="rounded border p-2">
                      <summary className="cursor-pointer">[{c.n}] {c.document}, page {c.page}</summary>
                      <blockquote className="mt-1 border-l-2 pl-2 italic">{c.quote}</blockquote>
                    </details>
                  ))}
                </div>
              )}
            </div>
          ))}
          {busy && <p className="text-gray-500">Searching your documents…</p>}
          <div ref={end} />
        </div>
        <div className="flex gap-2 border-t p-4">
          <input className="flex-1 rounded border p-2" placeholder="Ask about your documents…" value={q}
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask()} />
          <button className="rounded bg-black px-4 text-white disabled:opacity-50" disabled={busy} onClick={ask}>Ask</button>
        </div>
      </main>
    </div>
  );
}
