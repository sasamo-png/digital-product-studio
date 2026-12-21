import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { prisma } from "./prisma";
import { providerFor, type Step } from "./studio";
export const providers = ["OpenAI", "OpenRouter", "ElevenLabs"] as const;
export function master() {
  let value = process.env.DPS_AUTOMATION_KEY || "";
  if (!value && process.env.STUDIO_VERSION)
    try {
      value = readFileSync("/keys/automation", "utf8").trim();
    } catch {}
  return /^[a-f0-9]{64}$/.test(value) ? Buffer.from(value, "hex") : null;
}
export function internal(req: Request) {
  const key = master();
  const proof = Buffer.from(req.headers.get("x-studio-runner") || "", "hex");
  return (
    key &&
    proof.length === 32 &&
    timingSafeEqual(
      proof,
      createHmac("sha256", key).update("studio-tick-v1").digest(),
    )
  );
}
export function seal(id: string, value: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([
    iv,
    cipher.update(value, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
export function openKey(id: string, value: string, key: Buffer) {
  const buf = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(buf.subarray(-16));
  return Buffer.concat([
    cipher.update(buf.subarray(12, -16)),
    cipher.final(),
  ]).toString();
}
export async function validateSchedule(steps: Step[]) {
  const key = master();
  if (!key)
    return "Este servidor no tiene ejecutor de tareas. Programa en el NAS.";
  const saved = await prisma.automationConfig.findMany({
    where: { id: { in: ["runner", ...providers] } },
  });
  const heartbeat = saved.find((x) => x.id === "runner");
  if (!heartbeat || Date.now() - heartbeat.updated.getTime() > 210000)
    return "El NAS no ha confirmado actividad reciente. Comprueba su conexión.";
  for (const id of new Set(steps.map(providerFor).filter(Boolean))) {
    const row = saved.find((x) => x.id === id);
    if (!row)
      return "Guarda la clave de " + id + " para el NAS en Flujos de trabajo.";
    try {
      openKey(id, row.value, key);
    } catch {
      return "Vuelve a guardar la clave de " + id + ".";
    }
  }
}
