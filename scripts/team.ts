/**
 * Adds your real team from scripts/team.json: logins with their role and extra
 * permissions, plus dispatchers (riders, who don't sign in).
 *
 *   npm run team -- --dry-run   # only show what would happen
 *   npm run team                # do it
 *
 * Each new login gets its own random password. They are never printed: they are saved
 * to a PDF in this folder (team-accounts-<date>.pdf) for you to hand out. Keep it safe.
 *
 * Safe to run again: people who already have a login keep their password and are not in
 * the PDF; only their name, role, store and permissions are updated to match the file.
 * Nothing is ever deleted.
 *
 * Copy scripts/team.example.json to scripts/team.json and edit it. team.json is not
 * committed to Git because it holds people's email addresses.
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local or .env.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomInt } from "node:crypto";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { PERMISSIONS } from "../lib/permissions";
import { ROLE_LABEL } from "../lib/roles";
import { writeAccountsPdf, type AccountRow } from "./team-pdf";

const ROLES = ["manager", "support", "area_rep", "rep"] as const;
type Role = (typeof ROLES)[number];
type TeamUser = { name: string; email: string; role: Role; permissions: string[]; store?: string };
type TeamDispatcher = { name: string; phone?: string; vehicle?: string };

const dryRun = process.argv.includes("--dry-run");
const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key as string);

/** Reads and checks team.json. Every problem is reported at once, before anything is changed. */
function loadTeam(): { users: TeamUser[]; dispatchers: TeamDispatcher[] } {
  const file = join(process.cwd(), "scripts", "team.json");
  if (!existsSync(file)) fail(["scripts/team.json not found. Copy scripts/team.example.json to scripts/team.json and edit it."]);
  let raw: { users?: unknown[]; dispatchers?: unknown[] };
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return fail([`scripts/team.json is not valid JSON: ${(e as Error).message}`]);
  }

  const problems: string[] = [];
  const seen = new Set<string>();
  const users = (raw.users ?? []).map((u, i) => {
    const x = u as Record<string, unknown>;
    const name = String(x.name ?? "").trim();
    const email = String(x.email ?? "").trim().toLowerCase();
    const role = String(x.role ?? "").trim() as Role;
    const permissions = Array.isArray(x.permissions) ? x.permissions.map(String) : [];
    const store = x.store ? String(x.store).trim() : undefined;
    const who = name || email || `user #${i + 1}`;
    if (!name) problems.push(`${who}: "name" is missing.`);
    if (!/^\S+@\S+\.\S+$/.test(email)) problems.push(`${who}: "email" is missing or not an email address.`);
    if (seen.has(email)) problems.push(`${who}: the email ${email} is listed twice.`);
    seen.add(email);
    if (!ROLES.includes(role)) problems.push(`${who}: "role" must be one of ${ROLES.join(", ")} (got "${role}").`);
    for (const p of permissions) {
      if (!PERMISSION_KEYS.includes(p)) problems.push(`${who}: unknown permission "${p}". Allowed: ${PERMISSION_KEYS.join(", ")}.`);
    }
    if (role === "rep" && !store) problems.push(`${who}: a store rep needs "store" (the exact store name).`);
    if (role !== "rep" && store) problems.push(`${who}: only a store rep ("rep") has a "store".`);
    // Managers already have every permission, so none are stored for them.
    return { name, email, role, permissions: role === "manager" ? [] : [...new Set(permissions)], store };
  });
  const dispatchers = (raw.dispatchers ?? []).map((d, i) => {
    const x = d as Record<string, unknown>;
    const name = String(x.name ?? "").trim();
    if (!name) problems.push(`dispatcher #${i + 1}: "name" is missing.`);
    return { name, phone: x.phone ? String(x.phone) : undefined, vehicle: x.vehicle ? String(x.vehicle) : undefined };
  });
  if (problems.length) fail(problems);
  return { users, dispatchers };
}

/** 12 characters, easy to read aloud: no 0/O, 1/l/I. Always has a capital, a small letter and a digit. */
function newPassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789"];
  const all = sets.join("");
  const chars = sets.map((set) => set[randomInt(set.length)]);
  while (chars.length < 12) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function fail(lines: string[]): never {
  console.error("Fix scripts/team.json first:");
  for (const l of lines) console.error("  - " + l);
  process.exit(1);
}

type Res = { data: unknown; error: { message: string } | null };
function check<R extends Res>(res: R, what: string): NonNullable<R["data"]> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as NonNullable<R["data"]>;
}

async function main() {
  const team = loadTeam();

  config({ path: ".env.local" });
  config();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("The team file is fine, but NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in .env.local / .env");
    process.exit(1);
  }
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Check the database is up to date before creating anyone, so a run never stops halfway.
  const ready = await db.from("profiles").select("permissions").limit(1);
  if (ready.error) {
    console.error(
      `The database isn't ready: ${ready.error.message}\nRun \`npm run migrate\` first (it needs SUPABASE_DB_URL in .env.local), then run this again. Nothing was changed.`,
    );
    process.exit(1);
  }

  const existing = check(await db.auth.admin.listUsers({ perPage: 1000 }), "list users");
  const idByEmail = new Map(existing.users.map((u) => [u.email?.toLowerCase(), u.id]));
  const stores = check(await db.from("stores").select("id, name"), "read stores") as { id: string; name: string }[];
  const storeId = (name: string) => stores.find((s) => s.name.toLowerCase() === name.toLowerCase())?.id;

  const missingStores = team.users.filter((u) => u.store && !storeId(u.store)).map((u) => `${u.name}: no store named "${u.store}".`);
  if (missingStores.length) fail(missingStores);

  const created: AccountRow[] = [];
  const savePdf = async () => {
    if (!created.length) return;
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
    const file = join(process.cwd(), `team-accounts-${stamp}.pdf`);
    await writeAccountsPdf(file, {
      company: process.env.NEXT_PUBLIC_COMPANY_NAME ?? "Service Desk",
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "the app's sign-in page",
      createdOn: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
      accounts: created,
    });
    console.log(`\nPasswords for the ${created.length} new login(s) are in:\n  ${file}\nKeep that file private.`);
  };

  console.log(dryRun ? "Dry run: nothing will be changed.\n" : "");
  try {
    for (const u of team.users) {
      const exists = idByEmail.get(u.email);
      const summary = `${u.role}${u.store ? ` @ ${u.store}` : ""}${u.permissions.length ? ` + ${u.permissions.join(", ")}` : ""}`;
      console.log(`  ${exists ? "update" : "CREATE"}  ${u.name} <${u.email}>  ${summary}`);
      if (dryRun) continue;

      let id = exists;
      if (!id) {
        const password = newPassword();
        const res = check(await db.auth.admin.createUser({ email: u.email, password, email_confirm: true }), `create login ${u.email}`);
        id = res.user!.id;
        created.push({ name: u.name, role: ROLE_LABEL[u.role], email: u.email, password });
      }
      check(
        await db.from("profiles").upsert(
          { id, email: u.email, full_name: u.name, role: u.role, store_id: u.store ? storeId(u.store) : null, permissions: u.permissions },
          { onConflict: "id" },
        ),
        `save profile ${u.email}`,
      );
    }

    const haveDispatchers = check(await db.from("dispatchers").select("name"), "read dispatchers") as { name: string }[];
    for (const d of team.dispatchers) {
      const exists = haveDispatchers.some((x) => x.name.toLowerCase() === d.name.toLowerCase());
      console.log(`  ${exists ? "exists" : "CREATE"}  dispatcher ${d.name}`);
      if (dryRun || exists) continue;
      check(await db.from("dispatchers").insert({ name: d.name, phone: d.phone ?? null, vehicle: d.vehicle ?? null }), `add dispatcher ${d.name}`);
    }
  } finally {
    // Even if a later step fails, never lose the passwords of logins already created.
    await savePdf();
  }
  console.log(dryRun ? "\nRun `npm run team` to apply this." : "\nDone.");
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
