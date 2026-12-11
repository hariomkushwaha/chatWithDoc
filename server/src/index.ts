import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import multer from "multer";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { pool, migrate } from "./db";
import { ingest } from "./ingest";
import { answer } from "./rag";
import { checkLlm } from "./llm";

checkLlm();
const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 16) throw new Error("Set JWT_SECRET (16+ chars) in server/.env");

const app = express();
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:3000", credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 100 });
const chatLimiter = rateLimit({ windowMs: 60_000, limit: 30 });

const Creds = z.object({ email: z.string().email().max(200).transform((s) => s.toLowerCase()), password: z.string().min(8).max(200) });

function setCookie(res: express.Response, id: string) {
  const token = jwt.sign({ sub: id }, SECRET!, { expiresIn: "7d" });
  res.cookie("token", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 864e5 });
}

app.post("/auth/signup", authLimiter, async (req, res) => {
  const p = Creds.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Valid email and a password of 8+ characters required." });
  try {
    const { rows } = await pool.query("insert into users(email,password_hash) values($1,$2) returning id",
      [p.data.email, await bcrypt.hash(p.data.password, 11)]);
    setCookie(res, rows[0].id);
    res.json({ email: p.data.email });
  } catch { res.status(409).json({ error: "Could not create account." }); }
});

app.post("/auth/login", authLimiter, async (req, res) => {
  const p = Creds.safeParse(req.body);
  const bad = () => res.status(401).json({ error: "Invalid email or password." });
  if (!p.success) return bad();
  const { rows } = await pool.query("select id,password_hash from users where email=$1", [p.data.email]);
  if (!rows[0] || !(await bcrypt.compare(p.data.password, rows[0].password_hash))) return bad();
  setCookie(res, rows[0].id);
  res.json({ email: p.data.email });
});

app.post("/auth/logout", (_req, res) => { res.clearCookie("token"); res.json({ ok: true }); });

const requireAuth: express.RequestHandler = (req, res, next) => {
  try { (req as any).userId = (jwt.verify(req.cookies.token, SECRET!) as any).sub; next(); }
  catch { res.status(401).json({ error: "Not signed in." }); }
};
const uid = (req: express.Request) => (req as any).userId as string;

app.get("/auth/me", requireAuth, async (req, res) => {
  const { rows } = await pool.query("select email from users where id=$1", [uid(req)]);
  rows[0] ? res.json(rows[0]) : res.status(401).json({ error: "Not signed in." });
});

app.get("/documents", requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    "select id,name,version,status,error,pages,created_at from documents where user_id=$1 order by created_at desc", [uid(req)]);
  res.json(rows);
});

app.post("/documents", requireAuth, upload.single("file"), async (req, res) => {
  const f = req.file;
  if (!f || f.buffer.subarray(0, 5).toString() !== "%PDF-") return res.status(400).json({ error: "Please upload a valid PDF." });
  const name = f.originalname.replace(/[^\w.\- ()]/g, "_").slice(0, 150);
  const { rows } = await pool.query(
    `insert into documents(user_id,name,version)
     values($1,$2,coalesce((select max(version) from documents where user_id=$1 and name=$2),0)+1) returning id`,
    [uid(req), name]);
  ingest(rows[0].id, uid(req), name, f.buffer);
  res.status(202).json({ id: rows[0].id });
});

app.delete("/documents/:id", requireAuth, async (req, res) => {
  if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: "Bad id." });
  await pool.query("delete from documents where id=$1 and user_id=$2", [req.params.id, uid(req)]);
  res.json({ ok: true });
});

const ChatBody = z.object({
  question: z.string().min(1).max(2000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(10).default([]),
  documentIds: z.array(z.string().uuid()).max(100).nullable().default(null),
});
app.post("/chat", requireAuth, chatLimiter, async (req, res) => {
  const p = ChatBody.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid request." });
  try { res.json(await answer(uid(req), p.data.question, p.data.history, p.data.documentIds)); }
  catch (e) { console.error(e); res.status(500).json({ error: "Something went wrong answering that." }); }
});

await migrate();

await pool.query("update documents set status='failed', error='Interrupted; please re-upload.' where status='processing'");
app.listen(4000, () => console.log("API on http://localhost:4000"));
