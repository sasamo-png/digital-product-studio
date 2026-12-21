// Private, single-owner Vercel edition. Never used by the NAS worker.
// Each operation sees an isolated SQLite file. Only publish after a successful
// commit, using the last observed ETag so concurrent requests cannot overwrite.
import { PrismaClient } from "@studio/db";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";

const path = "private/studio-v1.sqlite.gz";
type Snapshot = { data: Buffer; etag?: string };
let reading: Promise<Snapshot> | undefined;
async function snapshot(): Promise<Snapshot> {
  const response = await get(path, { access: "private", useCache: false });
  if (!response)
    return {
      data: await readFile(join(process.cwd(), "prisma", "blank.sqlite")),
    };
  if (response.statusCode !== 200) throw Error("Lectura incompleta");
  return {
    data: gunzipSync(
      Buffer.from(await new Response(response.stream).arrayBuffer()),
    ),
    etag: response.blob.etag,
  };
}
async function withDB<T>(
  write: boolean,
  run: (db: PrismaClient) => Promise<T>,
) {
  const source = await (reading ??= snapshot().finally(() => {
    reading = undefined;
  }));
  const file = join(tmpdir(), "studio-" + randomUUID() + ".sqlite");
  const db = new PrismaClient({ datasourceUrl: "file:" + file });
  try {
    await writeFile(file, source.data, { flag: "wx", mode: 0o600 });
    const result = await run(db);
    await db.$disconnect();
    if (write) {
      const bytes = await readFile(file);
      if (bytes.length > 64 * 1024 * 1024)
        throw Error("Espacio de la edición privada agotado");
      await put(path, gzipSync(bytes), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: !!source.etag,
        ifMatch: source.etag,
        contentType: "application/gzip",
      });
    }
    return result;
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError)
      throw Object.assign(Error("Conflicto de edición"), { code: "P2025" });
    throw e;
  } finally {
    await db.$disconnect();
    await unlink(file).catch(() => {});
  }
}
type Args = {
  data?: Record<string, unknown>;
  select?: Record<string, boolean>;
};
const parse = (v: unknown) => {
  if (v && typeof v === "object" && "data" in v && typeof v.data === "string")
    v.data = JSON.parse(v.data);
  return v;
};
// Translate the NAS Json field at the adapter boundary. The SQLite provider
// has no skipDuplicates flag. Filter inside the same isolated snapshot.
async function call(
  db: PrismaClient,
  model: string,
  op: string,
  args: Args = {},
) {
  if (model === "resource" && op === "createMany") {
    const input = args.data as unknown as {
      id: string;
      kind: string;
      title: string;
      body: string;
      category: string;
      source: string;
      example: string;
    }[];
    const ids = new Set(
      (await db.resource.findMany({ select: { id: true } })).map((x) => x.id),
    );
    const data = [...new Map(input.map((x) => [x.id, x])).values()].filter(
      (x) => !ids.has(x.id),
    );
    return data.length ? db.resource.createMany({ data }) : { count: 0 };
  }
  if (model === "studioItem" && args.data?.data)
    args = {
      ...args,
      data: { ...args.data, data: JSON.stringify(args.data.data) },
    };
  const delegate = Reflect.get(db, model);
  const result = await delegate[op](args);
  return model !== "studioItem"
    ? result
    : Array.isArray(result)
      ? result.map(parse)
      : parse(result);
}
export const prisma = new Proxy({} as PrismaClient, {
  get(_, model: string) {
    if (model === "$transaction")
      return (run: (tx: PrismaClient) => Promise<unknown>) => withDB(true, run);
    if (model.startsWith("$") || model === "then") return undefined;
    return new Proxy(
      {},
      {
        get(_, op: string) {
          return (args: Args) =>
            withDB(!/^(find|count|groupBy|aggregate)/.test(op), (db) =>
              call(db, model, op, args),
            );
        },
      },
    );
  },
});
