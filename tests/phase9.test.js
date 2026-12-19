const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

test("application build and JavaScript syntax pass", () => {
  execFileSync(process.execPath, ["scripts/build.js"], { cwd: root, stdio: "pipe" });
  execFileSync(process.execPath, ["--check", "server.js"], { cwd: root, stdio: "pipe" });
  execFileSync(process.execPath, ["--check", "public/app.js"], { cwd: root, stdio: "pipe" });
});

test("migrations cover phases 1 through 8 and contain no malformed NOT NOT SQL", () => {
  const migrations = fs
    .readdirSync(path.join(root, "migrations"))
    .filter((file) => /^\d{3}_/.test(file) && file.endsWith(".sql"))
    .sort();

  assert.ok(migrations.some((file) => file.includes("003_phase1")));
  assert.ok(migrations.some((file) => file.includes("010_phase8")));
  assert.ok(migrations.some((file) => file.includes("024_phase09")));
  assert.ok(migrations.some((file) => file.includes("025_phase10")));

  for (const file of migrations) {
    const sql = fs.readFileSync(path.join(root, "migrations", file), "utf8");
    assert.doesNotMatch(sql, /\bNOT\s+NOT\b/i, `${file} contains malformed NOT NOT SQL`);
  }
});

test("README records implementation and external configuration status", () => {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(readme, /Phase 10/);
  assert.match(readme, /external configuration/);
});
