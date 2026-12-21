import "server-only";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { prisma } from "./prisma";
import { entry } from "./studio";
import { providers } from "./automation";
import {
  type Packet,
  type Reply,
  type Job,
  type Mirror,
  SyncError,
  jobID,
  sharedID,
} from "./sync-types";
import type { AutomationRun } from "@prisma/client";

const pairing = z.object({
  origin: z.string().regex(/^https:\/\/[a-z0-9.-]+\.vercel\.app$/),
  secret: z.string().regex(/^[a-f0-9]{64}$/),
});
export function paired() {
  if (!process.env.STUDIO_VERSION || process.env.VERCEL) return;
  try {
    return pairing.parse(JSON.parse(readFileSync("/keys/cloud-sync", "utf8")));
  } catch {
    return;
  }
}
const cacheID = "sync-mirror";
export async function mirror(): Promise<Mirror> {
  const row = await prisma.automationConfig.findUnique({
    where: { id: cacheID },
  });
  return row ? JSON.parse(row.value) : { version: 0, items: [] };
}
async function store(view: Mirror) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(24769315)`;
    const current = await tx.automationConfig.findUnique({
      where: { id: cacheID },
    });
    if (current && JSON.parse(current.value).version >= view.version) return;
    const value = JSON.stringify(view);
    await tx.automationConfig.upsert({
      where: { id: cacheID },
      create: { id: cacheID, value },
      update: { value },
    });
  });
}
export async function remote(msg: Packet): Promise<Reply> {
  const config = paired();
  if (!config) throw new SyncError("Falta enlazar el NAS.");
  try {
    const response = await fetch(config.origin + "/api/automation/sync", {
      method: "POST",
      headers: {
        authorization: "Bearer " + config.secret,
        "content-type": "application/json",
      },
      body: JSON.stringify(msg),
      signal: AbortSignal.timeout(24000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) {
      if ([400, 409, 413].includes(response.status))
        throw new SyncError((await response.json()).error, response.status);
      throw Error();
    }
    const data: Reply = await response.json();
    if (data.mirror) await store(data.mirror);
    return data;
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError(
      "Sin conexión con Vercel. Comprueba el estado del flujo antes de repetir.",
    );
  }
}

const outputID = (id: string) => "results:" + id;
export async function rememberOutput(
  job: string,
  index: number,
  output: string,
) {
  if (!jobID.safeParse(job).success) return;
  const id = outputID(job);
  const old = await prisma.automationConfig.findUnique({ where: { id } });
  const value = JSON.stringify({
    ...JSON.parse(old?.value || "{}"),
    [index]: output,
  });
  await prisma.automationConfig.upsert({
    where: { id },
    create: { id, value },
    update: { value },
  });
}
export async function report(job: AutomationRun) {
  if (!jobID.safeParse(job.id).success || job.status === "En curso") return;
  const id = outputID(job.id);
  const row = await prisma.automationConfig.findUnique({ where: { id } });
  const outputs: Record<string, string> = JSON.parse(row?.value || "{}");
  let skipped = 0;
  for (const [position, output] of Object.entries(outputs)) {
    const source = await prisma.studioItem.findUnique({
      where: { id: output },
    });
    const parsed = entry.safeParse(source);
    if (
      !source ||
      !parsed.success ||
      !["chat", "media"].includes(source.kind) ||
      (source.file && source.file.length > 2700000)
    ) {
      skipped++;
      continue;
    }
    try {
      await remote({
        op: "result",
        id: job.id,
        index: Number(position),
        item: parsed.data,
        file: source.file?.toString("base64"),
        mime: source.mime || undefined,
      });
    } catch (e) {
      if (e instanceof SyncError && [400, 413].includes(e.status)) {
        skipped++;
        continue;
      }
      throw e;
    }
  }
  await remote({
    op: "finish",
    id: job.id,
    started: job.started.toISOString(),
    status:
      job.status === "Completado"
        ? "Completado"
        : job.status === "Interrumpido"
          ? "Interrumpido"
          : "Error",
    detail: skipped
      ? job.detail + " · " + skipped + " resultado(s) solo en el NAS"
      : job.detail,
  });
  if (row) await prisma.automationConfig.deleteMany({ where: { id } });
}
async function accept(job: Job) {
  const flow = sharedID.parse(job.flow),
    scheduled = z.coerce.date().parse(job.scheduled);
  const id = jobID.parse(job.id);
  const { title, data } = entry.parse({
    kind: "flow",
    title: job.title,
    data: { steps: job.steps },
  });
  // A lost acknowledgement never creates a second provider request.
  const existing = await prisma.automationRun.findUnique({
    where: { flow_scheduled: { flow, scheduled } },
  });
  if (existing) {
    if (existing.id === id) await report(existing);
    else
      await remote({
        op: "finish",
        id,
        status: "Interrumpido",
        detail: "Turno ya reservado anteriormente.",
        started: existing.started.toISOString(),
      });
    return;
  }
  const saved = await prisma.automationRun.create({
    data: {
      id,
      flow,
      title,
      scheduled,
      status: "En curso",
      detail: "Recibido de Vercel",
    },
  });
  return { job: saved, steps: data.steps! };
}
export async function pull(busy: boolean) {
  if (!paired()) return;
  const connection = await prisma.automationConfig.findUnique({
    where: { id: "sync-contact" },
  });
  if (connection && Date.now() - connection.updated.getTime() < 21000) return;
  const keys = await prisma.automationConfig.findMany({
    where: { id: { in: [...providers] } },
    select: { id: true },
  });
  const { version } = await mirror();
  const last = Number(connection?.value || 0);
  const force = Date.now() - last > 45 * 60000;
  const out = await remote({
    op: "poll",
    version,
    busy,
    keys: keys.map((x) => z.enum(providers).parse(x.id)),
    force,
  });
  const value = String(force ? Date.now() : last);
  await prisma.automationConfig.upsert({
    where: { id: "sync-contact" },
    create: { id: "sync-contact", value },
    update: { value },
  });
  if (!busy && out.pending) return accept(out.pending);
}
