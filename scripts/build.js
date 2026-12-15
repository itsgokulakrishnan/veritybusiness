const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const screensDirectory = path.join(root, "public/screens");
const screens = fs.readdirSync(screensDirectory).filter((file) => file.endsWith(".html"));
if (screens.length !== 31) {
  throw new Error(`Expected 29 Stitch screens and 2 utility screens; found ${screens.length}.`);
}

for (const screen of screens) {
  const file = path.join(screensDirectory, screen);
  const html = fs.readFileSync(file, "utf8");
  if (!html.includes('<script src="/app.js" defer></script>')) {
    throw new Error(`${screen} is missing the shared app runtime.`);
  }
  const localRoutes = html.matchAll(/href="(\/screens\/[^"#?]+)(?:[?#][^"]*)?"/g);
  for (const [, route] of localRoutes) {
    const target = path.join(root, "public", route.slice(1));
    if (!fs.existsSync(target)) {
      throw new Error(`${screen} links to missing screen ${route}.`);
    }
  }
}

for (const file of ["server.js", "public/app.js", "scripts/migrate.js", "lib/database-url.js"]) {
  execFileSync(process.execPath, ["--check", path.join(root, file)], { stdio: "inherit" });
}

console.log(`Build checks passed: 29 Stitch screens, 2 utility screens, local routes, and JavaScript syntax.`);
