// Only used in the isolated Vercel build. Keep PostgreSQL for the NAS.
const fs = require("node:fs"),
  cp = require("node:child_process");
const build = () => cp.execSync("npm run build", { stdio: "inherit", windowsHide: true });
if (!process.env.BLOB_STORE_ID || process.env.DATABASE_URL) {
  build();
  process.exit(0);
}
if (process.env.VERCEL !== "1" || !process.env.VERCEL_DEPLOYMENT_ID)
  throw Error("Usa una copia de despliegue aislada.");
const file = "prisma/cloud.prisma";
const schema = fs
  .readFileSync("prisma/schema.prisma", "utf8")
  .replace('provider = "postgresql"', 'provider = "sqlite"')
  .replace(
    'provider = "prisma-client-js"',
    'provider = "prisma-client-js"\n  output = "../node_modules/@studio/db"',
  )
  .replace(/\bdata\s+Json\b/, "data String");
fs.writeFileSync(file, schema);
// Prisma's SQLite engine needs the file to exist on a clean Windows checkout.
fs.closeSync(fs.openSync("prisma/blank.sqlite", "a"));
cp.execFileSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "db", "push", "--schema=" + file],
  {
    env: { ...process.env, DATABASE_URL: "file:./blank.sqlite" },
    stdio: "inherit",
    windowsHide: true,
  },
);

const entry = "lib/prisma.ts";
const original = fs.readFileSync(entry);
try {
  fs.writeFileSync(entry, 'export { prisma } from "./blob-db";\n');
  build();
} finally {
  fs.writeFileSync(entry, original);
}
