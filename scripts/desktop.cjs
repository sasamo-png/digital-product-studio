const http = require("node:http"),
  https = require("node:https"),
  fs = require("node:fs"),
  path = require("node:path");
const nasHost = require("./nas-host.cjs");
const dir = path.join(__dirname, "../release/keys");
const auth =
  "Basic " +
  Buffer.from(
    "studio:" + fs.readFileSync(path.join(dir, "password"), "utf8").trim(),
  ).toString("base64");
const ca = fs.readFileSync(path.join(dir, "server.pem"));
const host = "127.0.0.1:3320";
http
  .createServer((req, res) => {
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== "http://" + host) ||
      (req.headers["sec-fetch-site"] === "cross-site" &&
        req.headers["sec-fetch-mode"] !== "navigate") ||
      !/^\/(?!\/)/.test(req.url)
    ) {
      res.writeHead(403);
      return res.end();
    }
    const headers = { ...req.headers, authorization: auth };
    delete headers["x-forwarded-host"];
    const r = https.request(
      {
        host: nasHost,
        port: 33443,
        ca,
        path: req.url,
        method: req.method,
        headers,
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    r.on("error", () => {
      if (!res.headersSent)
        res.writeHead(503, { "Content-Type": "text/plain;charset=utf-8" });
      res.end(
        "El NAS no está disponible. Comprueba la red y el certificado de Digital Product Studio.",
      );
    });
    req.pipe(r);
  })
  .listen(3320, "127.0.0.1");
const {update}=require('./sync.cjs');
setTimeout(update,10000);
setInterval(update,300000);
