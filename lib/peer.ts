import { timingSafeEqual } from "node:crypto";
export function cloudEnabled() {
  return (
    process.env.VERCEL === "1" &&
    /^[a-f0-9]{64}$/.test(process.env.DPS_SYNC_SECRET || "")
  );
}
export function validPeer(req: Request) {
  const supplied = Buffer.from(req.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + process.env.DPS_SYNC_SECRET);
  return (
    cloudEnabled() &&
    supplied.length === expected.length &&
    timingSafeEqual(supplied, expected)
  );
}
