import { cloudEnabled } from "@/lib/peer";
import { cloudStatus } from "@/lib/sync-cloud";
import { paired, mirror } from "@/lib/sync-nas";
import { prisma } from "@/lib/prisma";
import { master, providers, seal } from "@/lib/automation";
import { readJsonBody, jsonBodyErrorResponse } from "@/lib/http";
import { z } from "zod";
export const dynamic = "force-dynamic";
export async function GET() {
  if (cloudEnabled()) return Response.json(await cloudStatus());
  const config = await prisma.automationConfig.findMany({
    select: { id: true, updated: true },
  });
  const heartbeat = config.find((x) => x.id === "runner")?.updated;
  const runs = await prisma.automationRun.findMany({
    orderBy: { started: "desc" },
    take: 30,
  });
  const contact = config.find((x) => x.id === "sync-contact")?.updated;
  return Response.json({
    linked: !!paired(),
    synced: !!contact && Date.now() - contact.getTime() < 180000,
    version: (await mirror()).version,
    enabled: !!master(),
    online: !!heartbeat && Date.now() - heartbeat.getTime() < 210000,
    heartbeat,
    keys: config
      .filter((x) => providers.some((p) => p === x.id))
      .map((x) => x.id),
    runs,
  });
}
export async function POST(req: Request) {
  const key = master();
  if (!key)
    return Response.json(
      { error: "No hay ejecutor configurado." },
      { status: 503 },
    );
  try {
    const { id, secret } = z
      .object({
        id: z.enum(providers),
        secret: z.union([
          z
            .string()
            .trim()
            .regex(/^[!-~]{10,1024}$/),
          z.null(),
        ]),
      })
      .parse(await readJsonBody(req, 4096));
    if (secret === null)
      await prisma.automationConfig.deleteMany({ where: { id } });
    else {
      const value = seal(id, secret, key);
      await prisma.automationConfig.upsert({
        where: { id },
        create: { id, value },
        update: { value },
      });
    }
    return Response.json({ ok: true });
  } catch (e) {
    return (
      jsonBodyErrorResponse(e) ??
      Response.json(
        { error: "Revisa el proveedor y la clave." },
        { status: 400 },
      )
    );
  }
}
