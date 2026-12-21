const { execFileSync } = require("node:child_process");
const compose = (...args) =>
  execFileSync(
    "docker",
    ["compose", "-f", "scripts/compose.test.yml", ...args],
    { stdio: "inherit", windowsHide: true },
  );
try {
  compose("up", "-d", "--wait");
  execFileSync(
    process.execPath,
    ["node_modules/@playwright/test/cli.js", "test"],
    { stdio: "inherit", env: { ...process.env, DPS_FIXTURES: "1" } },
  );
} finally {
  compose("down");
}
