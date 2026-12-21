import { z } from "zod";
import { entry, type Item, type Step } from "./studio";
export const ref = z.object({
  id: z.string().min(1).max(100),
  revision: z.number().int().positive(),
});
export const sharedID = z.string().regex(/^sf-[a-f0-9-]{36}$/);
export const jobID = z.string().regex(/^sj-[a-f0-9-]{36}$/);
export const provider = z.enum(["OpenAI", "OpenRouter", "ElevenLabs"]);
export const change = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("save"),
    item: entry.refine((x) => x.kind === "flow"),
    ref: ref.extend({ id: sharedID }).optional(),
  }),
  z.object({ op: z.literal("remove"), ref: ref.extend({ id: sharedID }) }),
]);
export const packet = z.union([
  change,
  z.object({
    op: z.literal("poll"),
    version: z.number().int().nonnegative(),
    busy: z.boolean(),
    keys: z.array(provider).max(3),
    force: z.boolean(),
  }),
  z.object({
    op: z.literal("finish"),
    id: jobID,
    status: z.enum(["Completado", "Error", "Interrumpido"]),
    detail: z.string().max(600),
    started: z.string().datetime(),
  }),
  z.object({
    op: z.literal("result"),
    id: jobID,
    index: z.number().int().min(1).max(12),
    item: entry.refine((x) => x.kind === "chat" || x.kind === "media"),
    mime: z
      .string()
      .regex(/^(image\/(png|jpeg|webp)|audio\/(mpeg|wav|mp3|ogg)|video\/mp4)$/)
      .optional(),
    file: z
      .string()
      .regex(/^[a-zA-Z0-9+/]+=*$/)
      .max(3600000)
      .optional(),
  }),
]);
export type Change = z.infer<typeof change>;
export type Packet = z.infer<typeof packet>;
export type Mirror = { version: number; items: Item[] };
export type Run = {
  id: string;
  flow: string;
  title: string;
  scheduled: string;
  started: string;
  status: string;
  detail: string;
};
export type Job = Run & { steps: Step[] };
export type Registry = Mirror & { runs: Run[]; pending?: Job };
export type Reply = {
  mirror?: Mirror;
  pending?: Job;
  item?: Item;
  ok?: boolean;
};
export class SyncError extends Error {
  constructor(
    message: string,
    readonly status = 503,
  ) {
    super(message);
  }
}
export function syncError(e: SyncError) {
  return Response.json({ error: e.message }, { status: e.status });
}
export function nextTime(
  at: number,
  interval: number | undefined,
  now: number,
) {
  const period = (interval || 0) * 60000;
  return period
    ? new Date(
        at + (Math.floor((now - at) / period) + 1) * period,
      ).toISOString()
    : undefined;
}
