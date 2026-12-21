import { randomUUID } from "node:crypto";
import {
  type Change,
  type Registry,
  type Packet,
  type Reply,
  nextTime,
  SyncError,
} from "./sync-types";
import type { Item } from "./studio";

export function changeRegistry(db: Registry, msg: Change, now: number): Reply {
  const ref = msg.ref;
  const existing = db.items.find((x) => x.id === ref?.id);
  if (ref && (!existing || existing.revision !== ref.revision))
    throw new SyncError(
      "El flujo cambió en otro dispositivo. Recarga antes de editar.",
      409,
    );
  if (msg.op === "remove") {
    db.items = db.items.filter((x) => x.id !== ref!.id);
    return { ok: true };
  }
  const { title, data } = msg.item;
  const item: Item = {
    id: existing?.id || "sf-" + randomUUID(),
    kind: "flow",
    title,
    data: {
      steps: data.steps,
      interval: data.interval,
      next: data.next,
      immediate: data.immediate,
    },
    revision: (existing?.revision || 0) + 1,
    updatedAt: new Date(now).toISOString(),
  };
  db.items = [item, ...db.items.filter((x) => x.id !== item.id)];
  return { item };
}
export const dueAt = (item: Pick<Item, "data">) =>
  Math.min(
    ...[item.data.next, item.data.immediate].map((t) =>
      t ? Date.parse(t) : Infinity,
    ),
  );
export function earliest(db: Registry) {
  if (db.pending) return 0;
  return db.items.reduce(
    (t, x) => Math.min(t, dueAt(x)),
    Number.MAX_SAFE_INTEGER,
  );
}
// Save the reservation and advance the clock in the same conditional write.
// Redelivery always carries the same job id, even after a lost response.
export function reserve(db: Registry, now: number) {
  if (db.pending) return false;
  const flow = db.items
    .filter((x) => dueAt(x) <= now)
    .sort((a, b) => dueAt(a) - dueAt(b))[0];
  if (!flow) return false;
  const at = dueAt(flow),
    scheduled = new Date(at).toISOString(),
    started = new Date(now).toISOString();
  if (flow.data.next && Date.parse(flow.data.next) <= now)
    flow.data.next = nextTime(
      Date.parse(flow.data.next),
      flow.data.interval,
      now,
    );
  if (flow.data.immediate && Date.parse(flow.data.immediate) <= now)
    delete flow.data.immediate;
  flow.revision++;
  flow.updatedAt = started;
  const run = {
    id: "sj-" + randomUUID(),
    flow: flow.id,
    title: flow.title,
    scheduled,
    started,
    status: "En curso",
    detail: "Reservado para el NAS",
  };
  db.pending = { ...run, steps: flow.data.steps! };
  db.runs = [run, ...db.runs].slice(0, 30);
  return true;
}
export function finish(db: Registry, msg: Extract<Packet, { op: "finish" }>) {
  if (db.pending?.id !== msg.id) return false;
  const run = db.runs.find((r) => r.id === msg.id)!;
  Object.assign(run, {
    status: msg.status,
    detail: msg.detail,
    started: msg.started,
  });
  delete db.pending;
  return true;
}
