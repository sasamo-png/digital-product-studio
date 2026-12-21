import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { serializeMarketResearch } from "@/lib/market-research";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/market-research — lista las investigaciones guardadas (recientes primero).
export async function GET() {
  try {
    const research = await prisma.marketResearch.findMany({
      orderBy: { createdAt: "desc" },
      include: { competitors: true },
    });
    return NextResponse.json(research.map(serializeMarketResearch));
  } catch (err) {
    console.error("[market-research] fallo al listar:", err instanceof Error ? err.name : "Error");
    return NextResponse.json(
      { error: `No se pudieron cargar las investigaciones.` },
      { status: 500 }
    );
  }
}
