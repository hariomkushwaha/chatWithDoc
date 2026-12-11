import pg from "pg";
import fs from "node:fs";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function migrate() {
  const sql = fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
  await pool.query(sql);
}
