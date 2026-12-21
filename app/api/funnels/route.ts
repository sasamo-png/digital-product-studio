import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { serializeFunnel } from "@/lib/funnel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/funnels — lista los embudos guardados (más recientes primero).
export async function GET() {
  try {
    const funnels = await prisma.funnel.findMany({
      orderBy: { createdAt: "desc" },
      include: { product: true },
    });
    return NextResponse.json(funnels.map(serializeFunnel));
  } catch (err) {
    console.error("[funnels] fallo al listar:", err instanceof Error ? err.name : "Error");
    return NextResponse.json(
      { error: `No se pudieron cargar los embudos.` },
      { status: 500 }
    );
  }
}
