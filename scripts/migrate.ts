/**
 * Runs the SQL files in supabase/migrations/ that haven't been applied yet, in order.
 * Like `php artisan migrate`: it remembers what ran in a table (app_private.migrations),
 * so it is safe to run again and again.
 *
 *   npm run migrate              # apply pending migrations
 *   npm run migrate -- --status  # only list what is applied / pending
 *
 * Needs SUPABASE_DB_URL (the database connection string) in .env.local, .env or the
 * environment. Use the "Session pooler" string from Supabase → Connect.
 *
 * First run on a database that was set up by hand: nothing is recorded yet, so each
 * migration is checked against the database (see ALREADY_APPLIED) and the ones that are
 * clearly there are recorded without being run again.
 */
import { join } from "node:path";
import { migrate, type Db } from "./migrations";

async function main() {
  const { config } = await import("dotenv");
  config({ path: ".env.local" });
  config();
  const url = process.env.SUPABASE_DB_URL;
  if (!url) {
    console.error("Missing SUPABASE_DB_URL. Copy the Session pooler connection string from Supabase → Connect.");
    process.exit(1);
  }
  const { Client } = await import("pg");
  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  const db: Db = {
    exec: async (sql) => {
      await client.query(sql);
    },
    query: async (sql, params) => (await client.query(sql, params)).rows,
  };
  try {
    // One runner at a time, even if two deploys overlap.
    await db.exec(`select pg_advisory_lock(727274)`);
    const res = await migrate(db, join(process.cwd(), "supabase", "migrations"), {
      statusOnly: process.argv.includes("--status"),
    });
    if (process.argv.includes("--status") && res.pending.length === 0) console.log("Everything is up to date.");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
