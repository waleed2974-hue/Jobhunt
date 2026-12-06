// Creates the tables. Usage: set DATABASE_URL (or put it in .env.local), then `npm run db:migrate`.
import { readFileSync, existsSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"#\s]+)"?/);
    if (m) process.env.DATABASE_URL = m[1];
  }
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const sql = neon(url);
const statements = readFileSync(new URL("../schema.sql", import.meta.url), "utf8")
  .split(/;\s*$/m)
  .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
  .filter(Boolean);
for (const st of statements) await sql.query(st);
console.log(`OK: ${statements.length} statements applied`);
