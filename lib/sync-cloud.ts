import "server-only";
import { getCache } from "@vercel/functions";
import {
  get,
  head,
  put,
  BlobNotFoundError,
  BlobPreconditionFailedError,
} from "@vercel/blob";
import { prisma } from "./prisma";
import {
  type Packet,
  type Registry,
  type Reply,
  SyncError,
} from "./sync-types";
import { changeRegistry, earliest, reserve, finish } from "./sync-state";
import { providerFor } from "./studio";

const path = "private/automations-v1.json";
const cache = () =>
  getCache({
    namespace: "studio-" + process.env.VERCEL_PROJECT_ID + "-sync-v1",
  });
type Signal = { heartbeat: string; keys: string[]; version: number };
type Hint = { version: number; due: number };
async function cached<T>(id: string) {
  try {
    return (await cache().get(id)) as T | null;
  } catch {
    return null;
  }
}
async function remember(id: string, value: unknown, ttl: number) {
  try {
    await cache().set(id, value, { ttl });
  } catch {
    /* Only a hint. The private document is authoritative. */
  }
}
async function read(mutate = false) {
  // Read the storage validator before the representation. A concurrent change
  // must fail ifMatch, even when the network compresses JSON and changes its ETag.
  const tag = mutate
    ? await head(path)
        .then((x) => x.etag)
        .catch((e) => {
          if (e instanceof BlobNotFoundError) return undefined;
          throw e;
        })
    : undefined;
  const response = await get(path, {
    access: "private",
    useCache: false,
    headers: { "accept-encoding": "identity" },
  });
  if (!response)
    return {
      db: { version: 0, items: [], runs: [] } as Registry,
      etag: undefined,
    };
  if (response.statusCode !== 200)
    throw new SyncError("Lectura de flujos incompleta.");
  const db: Registry = await new Response(response.stream).json();
  if (mutate && !tag)
    throw new SyncError("Cambio simultáneo durante la lectura.", 409);
  return { db, etag: tag };
}
async function hint(db: Registry) {
  await remember("hint", { version: db.version, due: earliest(db) }, 3600);
}
export async function listCloud() {
  return (await read()).db.items;
}
export async function cloudStatus() {
  const signal = await cached<Signal>("nas");
  const h = await cached<Hint>("hint");
  let db = await cached<Pick<Registry, "runs" | "version">>("status");
  if (!db || db.version !== h?.version) {
    const current = await read();
    db = { version: current.db.version, runs: current.db.runs };
    await remember("status", db, 90);
  }
  return {
    cloud: true,
    enabled: true,
    online: !!signal && Date.now() - Date.parse(signal.heartbeat) < 180000,
    heartbeat: signal?.heartbeat,
    keys: signal?.keys || [],
    runs: db.runs,
    version: db.version,
    synced: signal?.version === db.version,
  };
}
async function result(msg: Extract<Packet, { op: "result" }>, db: Registry) {
  if (
    !db.pending ||
    db.pending.id !== msg.id ||
    msg.index > db.pending.steps.length
  )
    throw new SyncError("Reserva no válida.", 409);
  const id = msg.id + "-" + msg.index;
  if (
    await prisma.studioItem.findUnique({ where: { id }, select: { id: true } })
  )
    return;
  if (msg.item.kind === "media" && (!msg.mime || !msg.file))
    throw new SyncError("Archivo incompleto.", 400);
  await prisma.studioItem.create({
    data: {
      ...msg.item,
      id,
      ...(msg.item.kind === "media"
        ? { mime: msg.mime, file: Buffer.from(msg.file!, "base64") }
        : {}),
    },
    select: { id: true },
  });
}
export async function exchange(msg: Packet): Promise<Reply> {
  const now = Date.now();
  if (msg.op === "poll") {
    const previous = await cached<Signal>("nas");
    if (
      !previous ||
      previous.version !== msg.version ||
      previous.keys.join() !== msg.keys.join() ||
      now - Date.parse(previous.heartbeat) >= 60000
    )
      await remember(
        "nas",
        {
          heartbeat: new Date(now).toISOString(),
          keys: msg.keys,
          version: msg.version,
        },
        900,
      );
    const h = await cached<Hint>("hint");
    if (
      !msg.force &&
      h &&
      msg.version === h.version &&
      (msg.busy || h.due > now)
    )
      return { ok: true };
  }
  if (msg.op === "save" && (msg.item.data.next || msg.item.data.immediate)) {
    const signal = await cached<Signal>("nas");
    for (const step of msg.item.data.steps!) {
      const key = providerFor(step);
      if (key && (!signal || !signal.keys.includes(key)))
        throw new SyncError(
          "Configura " +
            key +
            " en Flujos de trabajo del NAS antes de programar.",
          400,
        );
    }
  }
  const { db, etag } = await read(msg.op !== "result");
  let reply: Reply = { ok: true };
  if (msg.op === "result") {
    try {
      await result(msg, db);
    } catch (e) {
      if (
        e instanceof Error &&
        e.message === "Espacio de la edición privada agotado"
      )
        throw new SyncError("Resultado disponible solo en el NAS.", 413);
      throw e;
    }
    return reply;
  }
  if (msg.op === "poll") {
    if (msg.busy || !reserve(db, now)) {
      await hint(db);
      return {
        mirror:
          msg.version !== db.version
            ? { version: db.version, items: db.items }
            : undefined,
        pending: msg.busy ? undefined : db.pending,
      };
    }
    reply.pending = db.pending;
  } else if (msg.op === "finish") {
    if (!finish(db, msg)) return reply;
  } else reply = changeRegistry(db, msg, now);
  db.version++;
  const bytes = JSON.stringify(db);
  if (Buffer.byteLength(bytes) > 2400000 && msg.op === "save")
    throw new SyncError(
      "El conjunto de flujos supera el espacio de sincronización.",
      413,
    );
  try {
    await put(path, bytes, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ifMatch: etag,
      contentType: "application/octet-stream",
    });
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError)
      throw new SyncError(
        "Hay otro cambio simultáneo. Vuelve a guardar tras actualizar.",
        409,
      );
    throw e;
  }
  await hint(db);
  return { ...reply, mirror: { version: db.version, items: db.items } };
}
