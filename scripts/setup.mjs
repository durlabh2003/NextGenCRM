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

let envText = existsSync(".env") ? readFileSync(".env", "utf8") : null;
const currentUrl = envText?.match(/^DATABASE_URL="?([^"\r\n]*)"?/m)?.[1] ?? "";

if (envText && isPgUrl(currentUrl)) {
  console.log(c.g("✔ .env already exists with a valid DATABASE_URL — leaving it unchanged"));
} else {
  if (envText) console.log(c.y(`! DATABASE_URL in .env is invalid ("${currentUrl}") — let's fix it.`));
  // line-queue reader: works for interactive terminals and piped input alike
  const rl = createInterface({ input: process.stdin });
  const lines = [];
  const waiters = [];
  let closed = false;
  rl.on("line", (l) => (waiters.length ? waiters.shift()(l) : lines.push(l)));
  rl.on("close", () => {
    closed = true;
    while (waiters.length) waiters.shift()("");
  });
  const ask = (q) => {
    process.stdout.write(q);
    if (lines.length) return Promise.resolve(lines.shift());
    if (closed) return Promise.resolve("");
    return new Promise((res) => waiters.push(res));
  };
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
  url = fixUrl(url);

  if (envText) {
    envText = envText.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL="${url}"`);
    writeFileSync(".env", envText);
    rl.close();
    console.log(c.g("✔ DATABASE_URL updated in .env"));
  } else {
    const pwd = (await ask("Password for demo users [Admin@123]: ")).trim() || "Admin@123";
    rl.close();
    const env = readFileSync(".env.example", "utf8")
      .replace(/^DATABASE_URL=.*$/m, `DATABASE_URL="${url}"`)
      .replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET="${randomBytes(48).toString("base64")}"`)
      .replace(/^SEED_PASSWORD=.*$/m, `SEED_PASSWORD="${pwd}"`);
    writeFileSync(".env", env);
    console.log(c.g("✔ .env created with a random AUTH_SECRET"));
  }
}

// 3. dependencies
step(3, "Installing dependencies (first run takes a few minutes)");
if (existsSync(path.join("node_modules", ".prisma", "client")) && existsSync(path.join("node_modules", "next"))) {
  console.log(c.g("✔ Dependencies already installed"));
} else if (!run("npm", ["install"])) fail("npm install failed. Check your internet connection / proxy and run this script again.");

// 4. database
step(4, "Creating database tables (skipped automatically if supabase/01_schema.sql was already run)");
const hasMigrations = existsSync(path.join("prisma", "migrations"));
const ok = hasMigrations ? run("npx", ["prisma", "migrate", "deploy"]) : run("npx", ["prisma", "migrate", "dev", "--name", "init"]);
if (!ok) {
  fail(
    "Could not reach PostgreSQL. Make sure it is installed and running, the database in DATABASE_URL exists\n" +
      "  (create it with:  createdb -U postgres nextgen_crm   or in pgAdmin), then fix .env and run this script again.\n" +
      "  No PostgreSQL? Use Docker:  docker compose up -d   — or a free cloud DB (neon.tech / supabase.com).",
  );
}

// 5. seed
step(5, "Loading demo data (existing data is kept)");
if (!run("npm", ["run", "db:seed"])) fail("Seeding failed — see the error above.");

console.log(`\n${c.g(c.b("✔ Setup complete!"))}\n\nStart the app:   ${c.b("npm run dev")}\nThen open:       ${c.b("http://localhost:3000")}\nLogin:           ${c.b("owner@nextgen.in")} (password you chose, default Admin@123)\n`);
