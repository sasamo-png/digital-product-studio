// The NAS only exposes TLS. Next listens on loopback inside its own container.
const https = require("node:https"),
  http = require("node:http"),
  fs = require("node:fs");
https
  .createServer(
    {
      key: fs.readFileSync("/keys/server.key"),
      cert: fs.readFileSync("/keys/server.pem"),
    },
    (req, res) => {
      const proxy = http.request(
        {
          hostname: "127.0.0.1",
          port: 3000,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, "x-forwarded-proto": "https" },
        },
        (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        },
      );
      proxy.on("error", () => {
        res.writeHead(503);
        res.end("Iniciando el estudio…");
      });
      req.pipe(proxy);
    },
  )
  .listen(3443, "0.0.0.0");

const crypto = require("node:crypto");
function startWorker() {
  const key = Buffer.from(
    fs.readFileSync("/keys/automation", "utf8").trim(),
    "hex",
  );
  if (key.length !== 32) throw Error("Clave del ejecutor inválida");
  const headers = {
    authorization:
      "Basic " +
      Buffer.from("studio:" + process.env.STUDIO_PASSWORD).toString("base64"),
    "x-studio-runner": crypto
      .createHmac("sha256", key)
      .update("studio-tick-v1")
      .digest("hex"),
  };
  let busy = false;
  async function tick() {
    const ping = busy;
    if (!ping) busy = true;
    try {
      await new Promise((resolve, reject) => {
        const request = http.request(
          {
            hostname: "127.0.0.1",
            port: 3000,
            path: "/api/automation/tick",
            method: "POST",
            headers: ping ? { ...headers, "x-heartbeat": "1" } : headers,
          },
          (response) => {
            response.resume();
            response.on("end", () =>
              response.statusCode === 200
                ? resolve()
                : reject(Error("Ejecución no disponible")),
            );
            response.on("error", reject);
          },
        );
        request.on("error", reject);
        request.setTimeout(ping ? 9000 : 4 * 3600000, () =>
          request.destroy(Error("Tiempo agotado")),
        );
        request.end();
      });
    } catch {
      console.warn("Ejecutor sin conexión al estudio. Reintentando.");
    } finally {
      if (!ping) busy = false;
    }
  }
  setInterval(tick, 12000);
}
if (fs.existsSync("/keys/automation")) startWorker();

// This process survives browser tabs and individual Next requests.
if (fs.existsSync("/keys/cloud-sync") && process.env.STUDIO_VERSION) {
  import("./radar/radar-worker.mjs")
    .then(({startRadar})=>startRadar())
    .catch(()=>console.warn("No se pudo iniciar el ejecutor del Radar."));
}
