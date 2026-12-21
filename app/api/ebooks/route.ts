import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { serializeEbook } from "@/lib/ebooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/ebooks — lista los ebooks guardados (más recientes primero).
export async function GET() {
  try {
    const ebooks = await prisma.ebook.findMany({
      orderBy: { createdAt: "desc" },
      include: { product: true },
    });
    return NextResponse.json(ebooks.map(serializeEbook));
  } catch (err) {
    console.error("[ebooks] fallo al listar:", err instanceof Error ? err.name : "Error");
    return NextResponse.json(
      { error: `No se pudieron cargar los ebooks.` },
      { status: 500 }
    );
  }
}
