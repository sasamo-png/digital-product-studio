// Publish a verified archive to the NAS, never push to the remote.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const exec = require("node:util").promisify(
  require("node:child_process").execFile,
);
const cwd = path.resolve(__dirname, ".."),
  out = path.join(cwd, "release");
const nas = path.win32.join("\\\\" + require("./nas-host.cjs"), "Container", "digital-product-studio", "releases");
const hash = (p) =>
  crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8").trim() : "");
const invoke = async (cmd, ...args) =>
  (
    await exec(cmd, args, {
      cwd,
      windowsHide: true,
      timeout: 900000,
      maxBuffer: 1e7,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    })
  ).stdout.trim();
const git = (...args) => invoke("git", ...args);
const delay = (ms) => new Promise((ok) => setTimeout(ok, ms));
const current = path.join(nas, "current");
const activate = (ver) => {
  if (!/^[a-f0-9]{64}$/.test(ver)) throw Error("Huella incorrecta");
  fs.writeFileSync(current + ".new", ver);
  fs.renameSync(current + ".new", current);
};
async function publish() {
  const file = path.join(out, "studio.tgz"),
    version = hash(file),
    dest = path.join(nas, version + ".tgz");
  const last = read(current);
  if (!last) throw Error("El NAS no está inicializado.");
  if (!fs.existsSync(dest)) {
    fs.copyFileSync(file, dest + ".part");
    fs.renameSync(dest + ".part", dest);
  }
  if (hash(dest) !== version) throw Error("Copia incompleta.");
  if (version !== last) activate(version);
  for (let i = 0; i < 48; i++) {
    try {
      const r = await fetch("http://127.0.0.1:3320/api/health", {
        signal: AbortSignal.timeout(4500),
      });
      if (r.ok && (await r.json()).version === version) return version;
    } catch {}
    await delay(5000);
  }
  if (read(current) === version && last !== version) activate(last);
  throw Error(
    "No se pudo validar la versión. Se ha restaurado el puntero anterior.",
  );
}
let running = false;
async function update() {
  if (running) return;
  running = true;
  const state = path.join(out, "deployed-main");
  try {
    if (
      !fs.existsSync(state) ||
      (await git("branch", "--show-current")) !== "main" ||
      (await git("status", "--porcelain"))
    )
      return;
    if (
      (await git("remote", "get-url", "origin")) !==
      "https://github.com/sasamo-png/digital-product-studio.git"
    )
      return;
    await git("fetch", "origin", "main");
    const head = await git("rev-parse", "HEAD"),
      remote = await git("rev-parse", "origin/main");
    if (head !== remote) {
      const base = await git("merge-base", head, remote);
      if (base === remote) return;
      if (base !== head)
        throw Error("Ramas divergentes. No se mezclaron los cambios.");
      await git("merge", "--ff-only", remote);
    }
    if (read(state) === remote) return;
    await invoke(
      "docker",
      "build",
      "--target",
      "export",
      "--output",
      "type=local,dest=release",
      ".",
    );
    if (
      (await git("status", "--porcelain")) ||
      (await git("rev-parse", "HEAD")) !== remote
    )
      throw Error("La carpeta cambió durante la compilación.");
    await publish();
    fs.writeFileSync(state, remote);
    fs.appendFileSync(
      path.join(out, "sync.log"),
      new Date().toISOString() + " Actualizado " + remote + "\n",
    );
  } catch (e) {
    fs.appendFileSync(
      path.join(out, "sync.log"),
      new Date().toISOString() +
        " Sin actualizar. " +
        (e.code || e.name) +
        "\n",
    );
  } finally {
    running = false;
  }
}
module.exports = { update, publish };
if (require.main === module)
  (process.argv.includes("--publish") ? publish() : update())
    .then((version) => console.info(version || "Comprobación finalizada"))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
