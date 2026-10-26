#!/usr/bin/env node
// One-time local setup: installs dependencies, creates .env, creates DB tables, loads demo data.
// Uses only Node built-ins so it can run BEFORE `npm install`.
//   node scripts/setup.mjs            (or double-click setup.bat on Windows)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const c = { g: (s) => `\x1b[32m${s}\x1b[0m`, y: (s) => `\x1b[33m${s}\x1b[0m`, r: (s) => `\x1b[31m${s}\x1b[0m`, b: (s) => `\x1b[1m${s}\x1b[0m` };
const step = (n, t) => console.log(`\n${c.b(`[${n}/5]`)} ${t}`);

function run(cmd, args) {
  console.log(c.y(`> ${cmd} ${args.join(" ")}`));
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: true });
  return r.status === 0;
}

function fail(msg) {
  console.error(`\n${c.r("✖ " + msg)}\n`);
  process.exit(1);
}

// 1. Node version
step(1, "Checking Node.js");
const major = Number(process.versions.node.split(".")[0]);
if (major < 20) fail(`Node.js 20 or newer is required (you have ${process.versions.node}). Download the LTS from https://nodejs.org`);
console.log(c.g(`✔ Node.js ${process.versions.node}`));

// 2. .env
step(2, "Configuring environment (.env)");
const isPgUrl = (u) => /^postgres(ql)?:\/\/[^\s]+@[^\s]+\/[^\s]+/.test(u);
// Supabase transaction pooler (port 6543) needs pgbouncer=true for Prisma
const fixUrl = (u) =>
  /pooler\.supabase\.com:6543/.test(u) && !/pgbouncer=true/.test(u) ? u + (u.includes("?") ? "&" : "?") + "pgbouncer=true" : u;

// line-queue reader: works for interactive terminals and piped input alike
let rl = null;
const lines = [];
const waiters = [];
let closed = false;
function ask(q) {
  if (!rl) {
    rl = createInterface({ input: process.stdin });
    rl.on("line", (l) => (waiters.length ? waiters.shift()(l) : lines.push(l)));
    rl.on("close", () => {
      closed = true;
      while (waiters.length) waiters.shift()("");
    });
  }
  process.stdout.write(q);
  if (lines.length) return Promise.resolve(lines.shift());
  if (closed) return Promise.resolve("");
  return new Promise((res) => waiters.push(res));
}
const getVar = (text, key) => text.match(new RegExp(`^${key}="?([^"\\r\\n]*)"?`, "m"))?.[1] ?? "";
const setVar = (text, key, value) =>
  new RegExp(`^${key}=.*$`, "m").test(text) ? text.replace(new RegExp(`^${key}=.*$`, "m"), `${key}="${value}"`) : `${text.trimEnd()}\n${key}="${value}"\n`;

let envText = existsSync(".env") ? readFileSync(".env", "utf8") : readFileSync(".env.example", "utf8");

// DATABASE_URL
const currentUrl = getVar(envText, "DATABASE_URL");
if (existsSync(".env") && isPgUrl(currentUrl)) {
  console.log(c.g("✔ DATABASE_URL is set"));
} else {
  if (existsSync(".env")) console.log(c.y(`! DATABASE_URL in .env is invalid ("${currentUrl}") — let's fix it.`));
  const def = "postgresql://postgres:postgres@localhost:5432/nextgen_crm?schema=public";
  console.log("\nPaste your PostgreSQL connection string.");
  console.log("  Supabase: Project → Connect → \"Session pooler\" URI (replace [YOUR-PASSWORD])");
  console.log("  Local:    press Enter for the default shown in brackets");
  let url = "";
  for (let tries = 0; tries < 5; tries++) {
    url = (await ask(`DATABASE_URL [${def}]: `)).trim().replace(/^"|"$/g, "") || def;
    if (isPgUrl(url)) break;
    console.log(c.r("  ✖ That is not a connection string. It must look like postgresql://USER:PASSWORD@HOST:PORT/DATABASE"));
    if (closed) fail("No valid DATABASE_URL given.");
  }
  if (!isPgUrl(url)) fail("No valid DATABASE_URL given.");
  if (/\[YOUR-PASSWORD\]/i.test(url)) fail("Replace [YOUR-PASSWORD] in the URL with your Supabase database password.");
  envText = setVar(envText, "DATABASE_URL", fixUrl(url));
}

// AUTH_SECRET
if (getVar(envText, "AUTH_SECRET").length < 32 || getVar(envText, "AUTH_SECRET").startsWith("change-me")) {
  envText = setVar(envText, "AUTH_SECRET", randomBytes(48).toString("base64"));
  console.log(c.g("✔ Generated a random AUTH_SECRET"));
}

// First Admin login (used by the seed only when no Admin exists in the database yet)
const validEmail = (e) => /^\S+@\S+\.\S+$/.test(e) && !/@example\.com$/i.test(e);
const validPwd = (p) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
if (validEmail(getVar(envText, "ADMIN_EMAIL")) && validPwd(getVar(envText, "ADMIN_PASSWORD"))) {
  console.log(c.g(`✔ First Admin login: ${getVar(envText, "ADMIN_EMAIL")}`));
} else {
  console.log("\nCreate your Admin login (skip with Enter if your database already has an Admin).");
  const email = (await ask("Admin email: ")).trim().toLowerCase();
  if (email) {
    if (!validEmail(email)) fail("That email doesn't look valid.");
    const name = (await ask("Admin name [Admin]: ")).trim() || "Admin";
    let pwd = "";
    for (let tries = 0; tries < 3 && !validPwd(pwd); tries++) {
      pwd = (await ask("Admin password (8+ chars, a letter and a number): ")).trim();
      if (!validPwd(pwd)) console.log(c.r("  ✖ Too weak — use 8+ characters with a letter and a number."));
    }
    if (!validPwd(pwd)) fail("No valid password given.");
    envText = setVar(setVar(setVar(envText, "ADMIN_NAME", name), "ADMIN_EMAIL", email), "ADMIN_PASSWORD", pwd);
  }
}
envText = envText.replace(/^#.*demo users.*\r?\n/m, "").replace(/^SEED_PASSWORD=.*\r?\n?/m, "");
writeFileSync(".env", envText);
console.log(c.g("✔ .env saved"));

// 3. dependencies
step(3, "Installing dependencies (first run takes a few minutes)");
if (existsSync(path.join("node_modules", ".prisma", "client")) && existsSync(path.join("node_modules", "next"))) {
  console.log(c.g("✔ Dependencies already installed"));
} else if (!run("npm", ["install"])) fail("npm install failed. Check your internet connection / proxy and run this script again.");
// always regenerate the Prisma client so it matches prisma/schema.prisma (roles etc.)
if (!run("npx", ["prisma", "generate"])) fail("prisma generate failed — see the error above.");

// 4. database
step(4, "Preparing the database");
const dbHelp =
  "  Make sure PostgreSQL is running and the database in DATABASE_URL exists (local: createdb -U postgres nextgen_crm),\n" +
  "  or for Supabase use the Session pooler URI with your real password. Fix .env and run this script again.";
const chk = spawnSync("node", ["scripts/check-db.mjs"], {
  encoding: "utf8",
  shell: true,
  env: { ...process.env, DATABASE_URL: getVar(envText, "DATABASE_URL") },
});
const state = (chk.stdout || "").trim().split(/\r?\n/).pop() || `ERROR:${(chk.stderr || "no output").trim().split(/\r?\n/)[0]}`;
if (state.startsWith("ERROR")) fail(`Could not connect to the database: ${state.slice(6)}\n${dbHelp}`);

if (state === "OLD") {
  console.log(c.y("\n! This database still has the OLD schema (4 roles + demo data)."));
  console.log(c.y("  To switch to Admin / Center / Counsellor with no demo data it must be wiped. ALL data in it will be deleted."));
  const answer = (await ask('  Type "wipe" to delete everything and reinstall, or press Enter to stop: ')).trim().toLowerCase();
  if (answer !== "wipe") fail("Stopped — nothing was changed.");
  if (!run("npx", ["prisma", "migrate", "reset", "--force", "--skip-seed"])) fail(`Resetting the database failed — see the error above.\n${dbHelp}`);
  console.log(c.g("✔ Database wiped and tables re-created"));
} else {
  if (!run("npx", ["prisma", "migrate", "deploy"])) fail(`Creating the tables failed — see the error above.\n${dbHelp}`);
  console.log(c.g(state === "READY" ? "✔ Tables already up to date" : "✔ Tables created"));
}

// 5. seed
step(5, "Adding system defaults and your Admin login (no demo data)");
if (!run("npm", ["run", "db:seed"])) fail("Seeding failed — see the error above.");

const adminEmail = getVar(envText, "ADMIN_EMAIL");
console.log(
  `\n${c.g(c.b("✔ Setup complete!"))}\n\nStart the app:   ${c.b("npm run dev")}  (or double-click start.bat)\nThen open:       ${c.b("http://localhost:3000")}\n` +
    (validEmail(adminEmail) ? `Login:           ${c.b(adminEmail)} with the password you chose\n` : "") +
    `\nTip: delete the ADMIN_PASSWORD line from .env now that your Admin account exists.\n`,
);
rl?.close();
