import { pull, report, rememberOutput } from "@/lib/sync-nas";
import { nextTime } from "@/lib/sync-types";
import { dueAt } from "@/lib/sync-state";
import { prisma } from "@/lib/prisma";
import {
  entry,
  stepModel,
  providerFor,
  renderStep,
  type Step,
} from "@/lib/studio";
import { internal, master, openKey } from "@/lib/automation";
import { POST as generate } from "@/app/api/studio/generate/route";
import { setTimeout as sleep } from "node:timers/promises";
import type { Result } from "@/lib/studio-client";

class TaskError extends Error {}
async function claim() {
  const now = Date.now();
  await prisma.automationRun.updateMany({
    where: { status: "En curso", updated: { lt: new Date(now - 15 * 60000) } },
    data: {
      status: "Interrumpido",
      detail: "Sin respuesta. Comprueba los resultados antes de repetir.",
    },
  });
  const rows = await prisma.studioItem.findMany({
    where: { kind: "flow" },
    select: { id: true, revision: true, title: true, data: true, kind: true },
  });
  const due = rows
    .map((row) => ({ row, parsed: entry.safeParse(row).data }))
    .filter((x) => x.parsed && dueAt(x.parsed) <= now)
    .sort((a, b) => dueAt(a.parsed!) - dueAt(b.parsed!));
  for (const { row, parsed } of due) {
    const { next, interval, ...rest } = parsed!.data;
    const at = dueAt(parsed!);
    if (rest.immediate && Date.parse(rest.immediate) <= now)
      delete rest.immediate;
    const future =
      next && Date.parse(next) <= now
        ? nextTime(Date.parse(next), interval, now)
        : next;
    const job = await prisma.$transaction(async (tx) => {
      const updated = await tx.studioItem.updateMany({
        where: { id: row.id, revision: row.revision },
        data: {
          revision: { increment: 1 },
          data: { ...rest, interval, ...(future ? { next: future } : {}) },
        },
      });
      if (!updated.count) return null;
      const previous = await tx.automationRun.findUnique({
        where: { flow_scheduled: { flow: row.id, scheduled: new Date(at) } },
      });
      if (previous) return null;
      return tx.automationRun.create({
        data: {
          flow: row.id,
          title: row.title,
          scheduled: new Date(at),
          status: "En curso",
          detail: "Preparando pasos",
        },
      });
    });
    if (job) return { job, steps: rest.steps! };
  }
}
async function invoke(
  s: Step,
  prompt: string,
  file: string | undefined,
  key: string,
  beat: () => Promise<unknown>,
) {
  const provider = providerFor(s);
  if (!provider) return { text: prompt };
  const header =
    provider === "OpenAI"
      ? "x-openai-key"
      : provider === "ElevenLabs"
        ? "x-eleven-key"
        : "x-router-key";
  let job: string | undefined;
  for (let n = 0; n < 120; n++) {
    if (n) {
      await sleep(5000);
      if (n % 6 === 0) await beat();
    }
    const response = await generate(
      new Request("http://localhost/api/studio/generate", {
        method: "POST",
        headers: { [header]: key, "content-type": "application/json" },
        body: JSON.stringify({
          mode: s.mode,
          model: stepModel(s),
          prompt,
          file: job ? undefined : file,
          job,
        }),
      }),
    );
    const result: Result & { error?: string } = await response.json();
    if (!response.ok)
      throw new TaskError(result.error || "Falló el proveedor.");
    if (!result.job) return result;
    job = result.job;
  }
  throw new TaskError("Tiempo agotado. Revisa el trabajo con el proveedor.");
}
export async function POST(req: Request) {
  if (!internal(req)) return new Response(null, { status: 403 });
  const heartbeat = () =>
    prisma.automationConfig.upsert({
      where: { id: "runner" },
      create: { id: "runner", value: "NAS" },
      update: { value: "NAS" },
    });
  await heartbeat();
  const busy = !!req.headers.get("x-heartbeat");
  const local = busy ? undefined : await claim();
  const shared = await pull(busy || !!local).catch(() => {
    console.warn(
      "Enlace con Vercel pendiente. Se reintentará automáticamente.",
    );
  });
  const task = local || shared;
  if (!task) return Response.json({ idle: true });
  const { job, steps } = task;
  const update = (status: string, detail: string) =>
    prisma.automationRun.update({
      where: { id: job.id, status: "En curso" },
      data: { status, detail },
    });
  let current = 0;
  try {
    const keys = new Map<string, string>();
    for (const id of new Set(steps.map(providerFor).filter(Boolean))) {
      const row = await prisma.automationConfig.findUnique({ where: { id } });
      if (!row) throw new TaskError("Falta la clave de " + id + ".");
      keys.set(id, openKey(id, row.value, master()!));
    }
    let previous = "",
      file: string | undefined;
    for (const s of steps) {
      current++;
      const beat = () =>
        update(
          "En curso",
          "Paso " + current + " de " + steps.length + " · " + s.mode,
        );
      await beat();
      const prompt = renderStep(s, previous, job.scheduled);
      const result = await invoke(
        s,
        prompt,
        ["Chat", "Imagen", "Vídeo", "PDF"].includes(s.mode) ? file : undefined,
        keys.get(providerFor(s)) || "",
        beat,
      );
      file = undefined;
      if (result.text) {
        previous = result.text;
        const mode = s.mode === "Plantilla" ? "Chat" : s.mode;
        const output = await prisma.studioItem.create({
          data: {
            kind: "chat",
            title: (job.title + " · " + current).slice(0, 150),
            data: {
              mode,
              messages: [
                { role: "user", content: prompt, group: 1 },
                {
                  role: "assistant",
                  model: stepModel(s),
                  content: previous,
                  mode,
                  group: 1,
                },
              ],
            },
          },
        });
        await rememberOutput(job.id, current, output.id);
      } else if (result.url) {
        const id = new URL(result.url, "http://localhost").searchParams.get(
          "media",
        )!;
        await rememberOutput(job.id, current, id);
        if (s.mode !== "Imagen" || current === steps.length) continue;
        const image = await prisma.studioItem.findUniqueOrThrow({
          where: { id },
          select: { file: true, mime: true },
        });
        file =
          "data:" + image.mime + ";base64," + image.file!.toString("base64");
      } else if (!result.url) throw new TaskError("Sin resultado.");
    }
    await update(
      "Completado",
      steps.length + " pasos · Resultados en Biblioteca",
    );
  } catch (e) {
    await update(
      "Error",
      (current ? "Paso " + current + " · " : "") +
        (e instanceof TaskError
          ? e.message
          : "Comprueba la conexión y la configuración del NAS."),
    );
  }
  if (job.id.startsWith("sj-")) {
    const finished = await prisma.automationRun.findUniqueOrThrow({
      where: { id: job.id },
    });
    await report(finished).catch(() =>
      console.warn("Resultados pendientes de sincronización."),
    );
  }
  return Response.json({ id: job.id });
}
