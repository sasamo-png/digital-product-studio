import { z } from "zod";
export const modes = [
  "Chat",
  "Comparar",
  "Imagen",
  "Vídeo",
  "Voz",
  "Música",
  "Efectos",
  "Transcribir",
  "Cambiar voz",
  "Doblaje",
  "PDF",
  "Código",
  "Estudio",
] as const;
export type Mode = (typeof modes)[number];
export const media = [
  "Imagen",
  "Vídeo",
  "Voz",
  "Música",
  "Efectos",
  "Cambiar voz",
  "Doblaje",
];
export const audioInput = ["Transcribir", "Cambiar voz", "Doblaje"];
export const presets = [
  {
    title: "Estratega de producto",
    body: "Valida el público, la promesa y la diferenciación. Propón un experimento barato y medible.",
  },
  {
    title: "Redactor de ventas",
    body: "Escribe copy concreto y cercano. No inventes testimonios, cifras ni resultados.",
  },
  {
    title: "Director de arte",
    body: "Diseña un concepto visual, paleta, composición y prompts de producción para una campaña.",
  },
];
export const labels = {
  chat: "Conversación",
  agent: "Agente",
  memory: "Memoria",
  flow: "Flujo",
  media: "Multimedia",
} as const;
export type Kind = keyof typeof labels;
const slug = z.string().regex(/^[a-zA-Z0-9._~:/-]{1,140}$/);
export const actions = [
  "Chat",
  "PDF",
  "Imagen",
  "Vídeo",
  "Voz",
  "Música",
  "Efectos",
  "Código",
  "Plantilla",
] as const;
const step = z.object({
  mode: z.enum(actions),
  body: z.string().trim().min(1).max(30000),
});
const message = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(100000),
  model: z.string().max(150).optional(),
  group: z.number().int().optional(),
  winner: z.boolean().optional(),
  mode: z.enum(modes).optional(),
});
export const entry = z
  .object({
    kind: z.enum(["chat", "agent", "memory", "flow", "media"]),
    title: z.string().trim().min(1).max(150),
    data: z.object({
      body: z.string().max(100000).optional(),
      product: z.string().max(120).optional(),
      agent: z.string().max(150).optional(),
      skill: z.string().max(100).optional(),
      messages: z.array(message).max(300).optional(),
      steps: z.array(step).min(1).max(12).optional(),
      model: slug.optional(),
      next: z.string().datetime().optional(),
      immediate: z.string().datetime().optional(),
      interval: z
        .union([z.literal(0), z.number().int().min(60).max(10080)])
        .optional(),
      mode: z.enum(modes).optional(),
      active: z.boolean().optional(),
      job: z.string().max(400).optional(),
    }),
  })
  .superRefine((v, c) => {
    if (
      v.kind === "flow"
        ? !v.data.steps
        : v.kind === "chat"
          ? !v.data.messages?.length
          : v.kind === "media"
            ? !v.data.mode
            : !v.data.body?.trim()
    )
      c.addIssue({ code: "custom", message: "Faltan datos." });
  });
export type Entry = z.infer<typeof entry>;
export type Item = Entry & { id: string; revision: number; updatedAt: string };
export type Message = z.infer<typeof message>;
export type Step = z.infer<typeof step>;
export const generate = z.object({
  mode: z.enum(modes),
  model: slug,
  prompt: z.string().trim().min(1).max(50000),
  context: z.string().max(32000).default(""),
  history: z.array(message).max(24).default([]),
  web: z.boolean().default(false),
  reason: z.boolean().default(false),
  voice: z
    .string()
    .regex(/^[\w-]{1,90}$/)
    .default("coral"),
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .default("es"),
  file: z.string().max(16000000).optional(),
  job: z.string().max(400).optional(),
  product: z.string().max(120).optional(),
  temporary: z.boolean().default(false),
});
export type Generation = z.infer<typeof generate>;

export function stepModel(s: Step) {
  return (
    (
      {
        Imagen: "gpt-image-1",
        Vídeo: "google/veo-3.1",
        Voz: "openai",
        Música: "eleven",
        Efectos: "eleven",
        Plantilla: "local",
      } as Record<string, string>
    )[s.mode] || "gpt-4.1-mini"
  );
}
export const providerFor = (s: Step) =>
  s.mode === "Plantilla"
    ? ""
    : stepModel(s) === "eleven"
      ? "ElevenLabs"
      : stepModel(s).includes("/")
        ? "OpenRouter"
        : "OpenAI";
export const renderStep = (s: Step, previous: string, now: Date) =>
  (
    s.body
      .replaceAll("{{fecha}}", now.toISOString().slice(0, 10))
      .replaceAll("{{hora}}", now.toISOString().slice(11, 16)) +
    (previous ? "\n\nResultado anterior:\n" + previous : "")
  ).slice(0, 48000);
export type Resource = {
  id: string;
  kind: "prompt" | "agent" | "skill";
  title: string;
  body: string;
  example: string;
  category: string;
  source: string;
};
