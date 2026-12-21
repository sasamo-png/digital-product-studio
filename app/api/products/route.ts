import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/products — lista ligera de productos (para selectores).
export async function GET() {
  try {
    const products = await prisma.product.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        type: true,
        status: true,
        description: true,
        niche: true,
        price: true,
      },
    });
    return NextResponse.json(products);
  } catch (err) {
    console.error(
      "[products] fallo al listar:",
      err instanceof Error ? err.name : "Error",
    );
    return NextResponse.json(
      { error: `No se pudieron cargar los productos.` },
      { status: 500 },
    );
  }
}

import { z } from "zod";
import { readJsonBody, jsonBodyErrorResponse } from "@/lib/http";
const product = z.object({
  id: z.string().max(100).optional(),
  title: z.string().trim().min(1).max(150),
  description: z.string().max(6000).nullable(),
  niche: z.string().max(200).nullable(),
  price: z.number().min(0).max(10000000),
  type: z.enum(["ebook", "course", "template", "service", "other"]),
  status: z.enum(["draft", "published", "archived"]),
});
export async function POST(req: Request) {
  try {
    const parsed = product.safeParse(await readJsonBody(req));
    if (!parsed.success)
      return Response.json(
        { error: "Revisa los datos del producto." },
        { status: 400 },
      );
    const { id, ...data } = parsed.data;
    return Response.json(
      await (id
        ? prisma.product.update({ where: { id }, data })
        : prisma.product.create({ data })),
    );
  } catch (e) {
    return (
      jsonBodyErrorResponse(e) ??
      Response.json(
        { error: "No se pudo guardar el producto." },
        { status: 500 },
      )
    );
  }
}
