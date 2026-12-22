import { validPeer } from "./lib/peer";
import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (v: string) => createHash("sha256").update(v).digest();
export function proxy(req: NextRequest) {
  const password = process.env.STUDIO_PASSWORD;
  const host = req.headers.get("host");
  const origin = req.headers.get("origin");
  if (
    !["HEAD", "GET"].includes(req.method) &&
    (req.headers.get("sec-fetch-site") === "cross-site" ||
      (origin && origin !== "https://" + host && origin !== "http://" + host))
  )
    return NextResponse.json(
      { error: "Origen no permitido." },
      { status: 403 },
    );
  if (
    !password &&
    process.env.NODE_ENV === "development" &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host || "")
  )
    return NextResponse.next();
  if (!password || password.length < 16)
    return new NextResponse(
      "Configura STUDIO_PASSWORD (mínimo 16 caracteres).",
      { status: 503 },
    );
  if (
    (req.nextUrl.pathname === "/api/automation/sync" || req.nextUrl.pathname === "/api/radar") &&
    req.method === "POST" &&
    validPeer(req)
  )
    return NextResponse.next();
  const auth = req.headers.get("authorization") || "";
  if (
    !auth.startsWith("Basic ") ||
    !timingSafeEqual(
      digest(Buffer.from(auth.slice(6), "base64").toString()),
      digest("studio:" + password),
    )
  )
    return new NextResponse("Acceso privado", {
      status: 401,
      headers: {
        "WWW-Authenticate":
          'Basic realm="Digital Product Studio", charset="UTF-8"',
        "Cache-Control": "no-store",
      },
    });
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static/|_next/image|favicon.ico).*)"],
};
