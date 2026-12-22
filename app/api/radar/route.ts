import { NextResponse } from "next/server";
import { z } from "zod";

import { readJsonBody, jsonBodyErrorResponse } from "@/lib/http";
import { buildAdsLibraryUrl, serializeRadar, type RawRadar } from "@/lib/radar";
import { paired } from "@/lib/sync-nas";
import { validPeer } from "@/lib/peer";
import { classifyRadarNiche } from "@/lib/ai/radar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Microservicio del robot (contenedor Docker aislado). Configurable por entorno.
const RADAR_URL = process.env.RADAR_URL?.trim().replace(/\/+$/, "");
const RADAR_SECRET = process.env.RADAR_SECRET; // opcional, si el robot añade auth

const inputSchema = z.object({
  keyword: z
    .string()
    .trim()
    .min(1, "Escribe una palabra clave o anunciante.")
    .max(120),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^(ALL|[A-Z]{2})$/)
    .default("ALL"),
  minAds: z.number().int().min(1).max(1000000).default(50),
  enrich: z.boolean().optional().default(true),
});

export async function POST(request: Request) {
  // 1. Parsear el cuerpo.
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (err) {
    return (
      jsonBodyErrorResponse(err) ??
      NextResponse.json(
        { error: "El cuerpo de la petición no es JSON válido." },
        { status: 400 },
      )
    );
  }

  // 2. Validar la entrada.
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Datos de entrada inválidos.",
        issues: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }
  const { keyword, country, enrich, minAds } = parsed.data;

  // JP Radar is optional. On a paired NAS, only send the search to Vercel.
  // Keep the user's OpenAI key on the server receiving the original request.
  const peer = validPeer(request);
  const connection = !RADAR_URL && !process.env.VERCEL ? paired() : undefined;
  let raw: RawRadar;
  try {
    if (!RADAR_URL && process.env.VERCEL === "1") {
      const { scanLibrary } = await import("@/lib/radar-browser");
      raw = await scanLibrary(keyword, country, minAds);
    } else {
      const url = buildAdsLibraryUrl(keyword, country);
      const endpoint = connection
        ? connection.origin + "/api/radar"
        : (RADAR_URL || "http://127.0.0.1:3010") + "/analyze";
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(105000),
        headers: {
          "Content-Type": "application/json",
          ...(connection
            ? { authorization: "Bearer " + connection.secret }
            : RADAR_SECRET
              ? { "x-radar-key": RADAR_SECRET }
              : {}),
        },
        body: JSON.stringify(
          connection ? { keyword, country, minAds, enrich: false } : { url, minAds },
        ),
      });
      if (!response.ok) throw Error("RADAR_HTTP_" + response.status);
      raw = await response.json();
      if (!raw?.ok || !Array.isArray(raw.ads))
        throw Error("RADAR_INVALID_RESPONSE");
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const timeout = err instanceof Error && /Timeout|Abort/.test(err.name);
    const blocked = message === "META_NO_READABLE_CARDS";
    console.warn(
      "[radar]",
      timeout
        ? "timeout"
        : blocked
          ? "meta_unavailable"
          : message.replace(/https?:\/\/\S+/g, "[URL]").slice(0, 180),
    );
    return NextResponse.json(
      {
        code: timeout
          ? "RADAR_TIMEOUT"
          : blocked
            ? "META_UNAVAILABLE"
            : "RADAR_UNAVAILABLE",
        error: timeout
          ? "La búsqueda tardó demasiado. Prueba con un país concreto."
          : blocked
            ? "Meta no ha devuelto anuncios legibles. Consulta la búsqueda en su biblioteca o inténtalo más tarde."
            : "El servicio de análisis no está disponible. Puedes continuar la búsqueda directamente en Meta.",
      },
      { status: timeout ? 504 : 503 },
    );
  }
  if (peer) return NextResponse.json(raw);
  const result = serializeRadar(raw);

  // 4. Enriquecer el nicho con IA (BYOK) si hay key. Con fallback al nicho del robot.
  const apiKey = request.headers.get("x-openai-key")?.trim();
  if (enrich && apiKey && result.ads.length) {
    try {
      const samples = result.ads
        .map((a) => a.copy)
        .filter((c) => c && c.length > 20)
        .slice(0, 8);
      if (samples.length) {
        const ai = await classifyRadarNiche(
          { country, pageName: result.pageName, samples },
          apiKey,
        );
        result.niche = ai.niche;
        result.angle = ai.angle;
        result.nicheSource = "ia";
      }
    } catch (err) {
      console.warn(
        "[radar] enriquecimiento IA falló, se usa el nicho del robot:",
        err instanceof Error ? err.name : "Error",
      );
    }
  }

  return NextResponse.json(result, { status: 200 });
}
