import { cloudEnabled } from "@/lib/peer";
import { listCloud, exchange } from "@/lib/sync-cloud";
import { paired, mirror, remote } from "@/lib/sync-nas";
import { type Change, SyncError, syncError } from "@/lib/sync-types";
import { validateSchedule } from "@/lib/automation";
import { prisma } from "@/lib/prisma";
import { entry } from "@/lib/studio";
import { readJsonBody, jsonBodyErrorResponse } from "@/lib/http";
import { z } from "zod";
export const dynamic = "force-dynamic";
const ref = z.object({
  id: z.string().min(1).max(100),
  revision: z.number().int().positive(),
});
const select = {
  id: true,
  kind: true,
  title: true,
  revision: true,
  updatedAt: true,
  data: true,
};
const conflict = () =>
  Response.json(
    {
      error:
        "Otro dispositivo ha cambiado este elemento. Recarga antes de editar.",
    },
    { status: 409 },
  );
const invalid = () =>
  Response.json(
    { error: "Datos incompletos o demasiado largos." },
    { status: 400 },
  );
const share = (msg: Change) => (cloudEnabled() ? exchange(msg) : remote(msg));
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("media");
  if (id) {
    const row = await prisma.studioItem.findUnique({
      where: { id },
      select: { file: true, mime: true },
    });
    if (!row?.file || !row.mime) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(row.file), {
      headers: {
        "Content-Type": row.mime,
        "Cache-Control": "private,no-store",
      },
    });
  }
  const items = await prisma.studioItem.findMany({
    orderBy: { updatedAt: "desc" },
    select,
  });
  if (cloudEnabled())
    items.push(
      ...(await listCloud()).map((x) => ({
        ...x,
        updatedAt: new Date(x.updatedAt),
      })),
    );
  else if (paired())
    items.push(
      ...(await mirror()).items.map((x) => ({
        ...x,
        updatedAt: new Date(x.updatedAt),
      })),
    );
  return Response.json({
    items,
    cloud: !!process.env.VERCEL,
    google: process.env.GOOGLE_CLIENT_ID || "",
  });
}
export async function POST(req: Request) {
  try {
    const body = await readJsonBody(req, 2000000);
    const check = ref.safeParse(body);
    const result = entry.safeParse(body);
    if (!result.success || result.data.kind === "media") return invalid();
    const data = result.data;
    if (!check.success && body && typeof body === "object" && "id" in body)
      return invalid();
    if (
      data.kind === "flow" &&
      (data.data.next || data.data.immediate) &&
      !cloudEnabled()
    ) {
      const problem = await validateSchedule(data.data.steps!);
      if (problem) return Response.json({ error: problem }, { status: 400 });
    }
    if (
      data.kind === "flow" &&
      (cloudEnabled() || paired()) &&
      (!check.success || check.data.id.startsWith("sf-"))
    ) {
      const result = await share({ op: "save", item: data, ref: check.data });
      return Response.json(result.item, { status: check.success ? 200 : 201 });
    }
    if (!check.success) {
      return Response.json(await prisma.studioItem.create({ data, select }), {
        status: 201,
      });
    }
    const { id, revision } = check.data;
    const row = await prisma.studioItem.update({
      where: { id, revision, kind: data.kind },
      data: { ...data, revision: { increment: 1 } },
      select,
    });
    return Response.json(row);
  } catch (e) {
    if (e instanceof SyncError) return syncError(e);
    return (
      jsonBodyErrorResponse(e) ??
      (e && typeof e === "object" && "code" in e && e.code === "P2025"
        ? conflict()
        : Response.json(
            { error: "Error guardando en el servidor." },
            { status: 500 },
          ))
    );
  }
}
export async function DELETE(req: Request) {
  try {
    const parsed = ref.safeParse(await readJsonBody(req));
    if (!parsed.success) return invalid();
    if (parsed.data.id.startsWith("sf-") && (cloudEnabled() || paired())) {
      await share({ op: "remove", ref: parsed.data });
      return Response.json({ ok: true });
    }
    const { count } = await prisma.studioItem.deleteMany({
      where: parsed.data,
    });
    return count ? Response.json({ ok: true }) : conflict();
  } catch (e) {
    if (e instanceof SyncError) return syncError(e);
    return jsonBodyErrorResponse(e) ?? invalid();
  }
}
