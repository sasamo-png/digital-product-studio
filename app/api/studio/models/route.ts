import { z } from "zod";
const model = z.object({
  id: z
    .string()
    .regex(/^[\w.~:-]+\/[\w.~:/-]+$/)
    .max(140),
  name: z.string(),
  architecture: z.object({ output_modalities: z.array(z.string()) }).optional(),
});
async function catalog(route: string, fallback: string) {
  const r = await fetch("https://openrouter.ai/api/v1/" + route, {
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) return [];
  const list = z.array(z.unknown()).parse((await r.json()).data);
  return list.flatMap((m) => {
    const p = model.safeParse(m);
    if (!p.success) return [];
    return [
      {
        id: p.data.id,
        name: p.data.name,
        outputs: p.data.architecture?.output_modalities || [fallback],
      },
    ];
  });
}
export async function GET() {
  const lists = await Promise.all(
    [
      ["videos/models", "video"],
      ["models?output_modalities=image", "image"],
      ["models", "text"],
    ].map(([path, mode]) => catalog(path, mode).catch(() => [])),
  );
  const merged = new Map<
    string,
    { id: string; name: string; outputs: string[] }
  >();
  for (const m of lists.flat()) {
    const entry = merged.get(m.id);
    if (entry) entry.outputs = [...new Set([...entry.outputs, ...m.outputs])];
    else merged.set(m.id, m);
  }
  return Response.json([...merged.values()], {
    status: merged.size ? 200 : 503,
  });
}
