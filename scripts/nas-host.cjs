const fs = require("node:fs");
const path = require("node:path");
const file = path.join(__dirname, "../release/keys/nas-host");
const host = process.env.DPS_NAS_HOST?.trim() ||
  (fs.existsSync(file) && fs.readFileSync(file, "utf8").trim());
if (!host || !require("node:net").isIPv4(host))
  throw Error("Define la IPv4 local del NAS en DPS_NAS_HOST o release/keys/nas-host.");
module.exports = host;
