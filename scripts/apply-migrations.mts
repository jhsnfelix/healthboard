/**
 * Applies every SQL file in supabase/migrations (in filename order) to the
 * database at SUPABASE_DB_URL. Idempotent per file via a simple ledger table.
 *
 * Usage:
 *   SUPABASE_DB_URL="postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres" \
 *     npm run db:migrate
 *
 * Get the connection string from: Supabase Dashboard → Project Settings →
 * Database → Connection string (use the "URI" / direct connection, and paste
 * your DB password). The pooler URL (port 6543) also works.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Client } from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, "..", "supabase", "migrations");

async function main() {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) {
    console.error("SUPABASE_DB_URL is required.");
    process.exit(1);
  }

  const client = new Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  await client.query(`
    create table if not exists public._migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const { rowCount } = await client.query(
      "select 1 from public._migrations where name = $1",
      [file],
    );
    if (rowCount) {
      console.log(`• skip   ${file} (already applied)`);
      continue;
    }
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    console.log(`→ apply  ${file}`);
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into public._migrations(name) values ($1)", [
        file,
      ]);
      await client.query("commit");
      console.log(`✓ done   ${file}`);
    } catch (err) {
      await client.query("rollback");
      console.error(`✗ failed ${file}:`, err);
      await client.end();
      process.exit(1);
    }
  }

  await client.end();
  console.log("All migrations applied.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
