import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await prisma.studioItem.count();
    return Response.json({
      ok: true,
      version:
        process.env.STUDIO_VERSION ||
        process.env.VERCEL_DEPLOYMENT_ID ||
        "local",
    });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
