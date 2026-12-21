import { apiKeyHeaders } from "./use-api-key";
import { type Mode, type Message } from "./studio";
export async function json(url: string, init: RequestInit = {}) {
  const r = await fetch(url, { cache: "no-store", ...init });
  const body = await r.json().catch(() => null);
  if (!r.ok || !body)
    throw Error(body?.error || "No se pudo contactar con el estudio.");
  return body;
}
export type Result = { text?: string; url?: string; job?: string };
export type Task = {
  mode: Mode;
  model: string;
  prompt: string;
  history?: Message[];
  context?: string;
  file?: string;
  reason?: boolean;
  web?: boolean;
  product?: string;
  temporary?: boolean;
  voice?: string;
  language?: string;
  job?: string;
};
export function keyFor(model: string) {
  if (model === "eleven")
    return ["ElevenLabs", "x-eleven-key", sessionStorage.getItem("dps.eleven")];
  if (model.includes("/"))
    return ["OpenRouter", "x-router-key", sessionStorage.getItem("dps.router")];
  return ["OpenAI", "x-openai-key", apiKeyHeaders()["x-openai-key"]];
}
export async function run(
  task: Task,
  signal: AbortSignal,
  onJob?: (job: string) => void,
): Promise<Result> {
  const [provider, header, key] = keyFor(task.model);
  if (!key || !header)
    throw Error("Configura tu clave de " + provider + " en Conexiones.");
  for (let i = 0; i < 120; i++) {
    if (signal.aborted) throw Error("Cancelado.");
    const r = await fetch("/api/studio/generate", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", [header]: key },
      body: JSON.stringify(task),
    });
    if (r.ok && !r.headers.get("content-type")?.includes("application/json"))
      return { url: URL.createObjectURL(await r.blob()) };
    const data = await r.json().catch(() => null);
    if (!r.ok || !data)
      throw Error(data?.error || "El servidor no completó la petición.");
    if (!data.job) return data;
    onJob?.(data.job);
    task = { ...task, file: undefined, job: data.job };
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw Error(
    "Tiempo de espera agotado. Comprueba el trabajo con el proveedor.",
  );
}
export function download(content: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export const examples: Partial<Record<Mode, string>> = {
  Chat: "Define el público y la promesa de un ebook de repostería para principiantes.",
  Comparar:
    "Propón tres enfoques para un anuncio de mi próximo curso. Explica qué hipótesis valida cada uno.",
  Imagen:
    "Una portada editorial de pastelería artesanal con luz natural, tonos melocotón y espacio para el título.",
  Vídeo:
    "Plano detalle cinematográfico de un croissant sobre una mesa de mármol, suave luz de amanecer.",
  Voz: "Descubre cómo transformar tu primera receta en un producto digital.",
  Música:
    "Base instrumental cálida de guitarra y piano para un tutorial de cocina.",
  Efectos: "Una cafetera de fondo y el sonido de una taza sobre madera.",
  PDF: "Redacta una propuesta de lanzamiento de cuatro semanas con entregables y presupuesto.",
  Código:
    "Diseña una calculadora interactiva del margen por venta con gastos de publicidad.",
  Estudio: "Prepara una prueba de cinco preguntas sobre el contenido adjunto.",
};
