/** The migration runner behind `npm run migrate` (see scripts/migrate.ts). */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** The few database calls the runner needs; lets tests use an in-memory Postgres. */
export type Db = {
  /** Run one or more statements, no parameters. */
  exec(sql: string): Promise<void>;
  /** Run one statement and return its rows. */
  query(sql: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
};

/**
 * How to tell that a migration from before tracking existed is already in the database.
 * Only used on the very first run. New migrations don't need an entry here.
 */
const ALREADY_APPLIED: Record<string, string> = {
  "0001_init.sql": `select to_regclass('public.tickets') is not null`,
  "0002_warranty_charges.sql": `select exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tickets' and column_name = 'under_warranty')`,
  "0003_area_rep_role.sql": `select exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
    where t.typname = 'user_role' and e.enumlabel = 'area_rep')`,
  "0004_area_reps.sql": `select exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'stores' and column_name = 'area_rep_id')`,
  "0005_user_permissions.sql": `select exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'permissions')`,
  "0006_product_types.sql": `select to_regclass('public.product_types') is not null`,
  "0007_ticket_items.sql": `select to_regclass('public.ticket_items') is not null`,
  "0008_review_permission.sql": `select to_regprocedure('public.covers_store(uuid)') is not null`,
  "0009_edit_and_quantity.sql": `select to_regprocedure('public.update_ticket(uuid,text,jsonb)') is not null`,
  "0010_reopen_tickets.sql": `select to_regprocedure('public.reopen_ticket(uuid,text)') is not null`,
};

export async function migrate(
  db: Db,
  dir: string,
  opts: { statusOnly?: boolean; log?: (line: string) => void } = {},
): Promise<{ applied: string[]; baselined: string[]; pending: string[] }> {
  const log = opts.log ?? console.log;
  const files = readdirSync(dir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();

  // The tracking table lives in a schema the API doesn't expose.
  const [{ existed }] = await db.query(`select to_regclass('app_private.migrations') is not null as existed`);
  const firstRun = !existed;
  if (firstRun && !opts.statusOnly) {
    await db.exec(`
      create schema if not exists app_private;
      create table app_private.migrations (name text primary key, applied_at timestamptz not null default now());
    `);
  }
  const done = new Set(firstRun ? [] : (await db.query(`select name from app_private.migrations`)).map((r) => String(r.name)));

  const applied: string[] = [];
  const baselined: string[] = [];
  const pending: string[] = [];

  for (const file of files) {
    if (done.has(file)) {
      if (opts.statusOnly) log(`  applied   ${file}`);
      continue;
    }
    // Set up by hand before tracking existed? Record it instead of running it twice.
    if (firstRun && ALREADY_APPLIED[file]) {
      const [row] = await db.query(ALREADY_APPLIED[file]);
      if (Object.values(row)[0] === true) {
        if (opts.statusOnly) log(`  applied   ${file} (found in the database, not recorded yet)`);
        else {
          await db.query(`insert into app_private.migrations (name) values ($1)`, [file]);
          log(`  recorded  ${file} (already in the database)`);
        }
        baselined.push(file);
        continue;
      }
    }
    if (opts.statusOnly) {
      log(`  PENDING   ${file}`);
      pending.push(file);
      continue;
    }
    // Each migration and its record are one transaction: it fully applies or not at all.
    await db.exec("begin");
    try {
      await db.exec(readFileSync(join(dir, file), "utf8"));
      await db.query(`insert into app_private.migrations (name) values ($1)`, [file]);
      await db.exec("commit");
    } catch (e) {
      await db.exec("rollback");
      throw new Error(`Migration ${file} failed and was rolled back: ${(e as Error).message}`);
    }
    log(`  migrated  ${file}`);
    applied.push(file);
  }

  if (applied.length) {
    // Tell the Supabase API about new tables/columns straight away.
    await db.exec(`notify pgrst, 'reload schema'`);
  }
  if (!opts.statusOnly) log(applied.length ? `Done: ${applied.length} migration(s) applied.` : "Nothing to migrate.");
  return { applied, baselined, pending };
}
