import { prisma } from "@/lib/prisma";
import { readJsonBody, jsonBodyErrorResponse } from "@/lib/http";
import { createHash } from "node:crypto";
import { z } from "zod";
export const dynamic = "force-dynamic";
const schema = z
  .array(
    z.object({
      kind: z.enum(["prompt", "skill", "agent"]),
      title: z.string().trim().min(1).max(150),
      body: z
        .string()
        .min(1)
        .max(30000)
        .refine((x) => !!x.trim()),
      category: z.string().max(120).default(""),
      example: z.string().max(30000).default(""),
      source: z.string().max(80).default("Personal"),
    }),
  )
  .min(1)
  .max(500);
export async function GET() {
  return Response.json(
    await prisma.resource.findMany({ orderBy: { title: "asc" } }),
  );
}
export async function POST(req: Request) {
  try {
    const parsed = schema.safeParse(await readJsonBody(req, 3000000));
    if (!parsed.success)
      return Response.json(
        { error: "Revisa el formato y las longitudes de los recursos." },
        { status: 400 },
      );
    const data = parsed.data.map((x) => ({
      ...x,
      id: createHash("sha256")
        .update(JSON.stringify([x.kind, x.title, x.body]))
        .digest("hex"),
    }));
    return Response.json(
      await prisma.resource.createMany({ data, skipDuplicates: true }),
    );
  } catch (e) {
    return (
      jsonBodyErrorResponse(e) ??
      Response.json(
        { error: "No se pudo guardar el catálogo." },
        { status: 500 },
      )
    );
  }
}
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return new Response(null, { status: 400 });
  return Response.json(await prisma.resource.deleteMany({ where: { id } }));
}
