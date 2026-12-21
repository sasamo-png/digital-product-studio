import { generate, type Generation } from "@/lib/studio";
import { jsonBodyErrorResponse, readJsonBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
export const maxDuration = 300;

const router = "https://openrouter.ai/api/v1";
const openai = "https://api.openai.com/v1";
const eleven = "https://api.elevenlabs.io/v1";
class Failure extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const bad = (error: string, status = 400) =>
  Response.json({ error }, { status });
const text = (content: string) =>
  content?.trim()
    ? Response.json({ text: content })
    : bad("El modelo no devolvió contenido.", 502);
async function call(
  req: Request,
  base: string,
  path: string,
  body?: object | FormData,
) {
  const key = req.headers
    .get(
      base === openai
        ? "x-openai-key"
        : base === router
          ? "x-router-key"
          : "x-eleven-key",
    )
    ?.trim();
  if (!key)
    throw new Failure(
      "Configura la clave de " +
        (base === openai
          ? "OpenAI"
          : base === router
            ? "OpenRouter"
            : "ElevenLabs") +
        " en Conexiones.",
    );
  const headers = new Headers();
  headers.set(
    base === eleven ? "xi-api-key" : "Authorization",
    base === eleven ? key : "Bearer " + key,
  );
  if (body && !(body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const res = await fetch(base + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body instanceof FormData ? body : JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(215000),
  });
  if (!res.ok)
    throw new Failure(
      (
        {
          401: "Clave de proveedor no válida.",
          402: "Saldo insuficiente en el proveedor.",
          403: "Tu plan no permite esta operación.",
          429: "Se ha alcanzado la cuota del proveedor.",
        } as Record<number, string>
      )[res.status] ||
        "El proveedor rechazó la solicitud. Comprueba el modelo, los formatos y tu plan.",
      502,
    );
  return res;
}
async function save(g: Generation, mime: string, file: Buffer) {
  if (!file.length || file.length > 50000000)
    throw new Failure("Archivo vacío o mayor de 50 MB.");
  if (g.temporary)
    return new Response(new Uint8Array(file), {
      headers: { "Content-Type": mime },
    });
  const item = await prisma.studioItem.create({
    data: {
      kind: "media",
      title: g.prompt.slice(0, 120),
      data: {
        mode: g.mode,
        body: g.prompt,
        model: g.model,
        product: g.product || "",
      },
      file,
      mime,
    },
    select: { id: true },
  });
  return Response.json({ url: "/api/studio?media=" + item.id });
}
async function binary(g: Generation, res: Response, mime: string) {
  if (!res.body) throw new Failure("No se recibió el archivo.", 502);
  const reader = res.body.getReader(),
    parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 50000000) {
      await reader.cancel();
      throw new Failure("El archivo supera 50 MB.");
    }
    parts.push(value);
  }
  return save(g, mime, Buffer.concat(parts));
}
function upload(g: Generation) {
  if (!g.file) throw new Failure("Selecciona un archivo.");
  const mime = g.file.split(";")[0].slice(5),
    ext = mime.split("/")[1].replace("mpeg", "mp3");
  return new File(
    [new Uint8Array(Buffer.from(g.file.split(",")[1], "base64"))],
    "origen." + ext,
    { type: mime },
  );
}
async function sound(req: Request, g: Generation) {
  const { mode, voice, prompt } = g;
  if (mode === "Voz" && g.model === "openai")
    return binary(
      g,
      await call(req, openai, "/audio/speech", {
        model: "gpt-4o-mini-tts",
        input: prompt,
        voice,
      }),
      "audio/mpeg",
    );
  if (mode === "Voz")
    return binary(
      g,
      await call(req, eleven, "/text-to-speech/" + voice, {
        model_id: "eleven_multilingual_v2",
        text: prompt,
      }),
      "audio/mpeg",
    );
  if (mode === "Efectos" || mode === "Música")
    return binary(
      g,
      await call(
        req,
        eleven,
        mode === "Efectos" ? "/sound-generation" : "/music",
        mode === "Efectos"
          ? { text: prompt }
          : { prompt, music_length_ms: 30000 },
      ),
      "audio/mpeg",
    );
  const form = new FormData();
  if (mode === "Cambiar voz") {
    form.append("audio", upload(g));
    form.append("model_id", "eleven_multilingual_sts_v2");
    return binary(
      g,
      await call(req, eleven, "/speech-to-speech/" + voice, form),
      "audio/mpeg",
    );
  }
  if (mode === "Doblaje") {
    if (!g.job) {
      form.append("file", upload(g));
      form.append("target_lang", g.language);
      return Response.json({
        job: (await (await call(req, eleven, "/dubbing", form)).json())
          .dubbing_id,
      });
    }
    if (!/^[\w-]+$/.test(g.job)) throw new Failure("Trabajo inválido.");
    const path = "/dubbing/" + g.job;
    const state = await (await call(req, eleven, path)).json();
    if (state.status === "failed") throw new Failure("Doblaje fallido.");
    if (state.status !== "dubbed") return Response.json({ job: g.job });
    const audio = await call(req, eleven, path + "/audio/" + g.language);
    return binary(
      g,
      audio,
      audio.headers.get("content-type")?.startsWith("video/")
        ? "video/mp4"
        : "audio/mpeg",
    );
  }
  form.append("file", upload(g));
  form.append("model_id", "scribe_v1");
  form.append("diarize", "true");
  const result = await (
    await call(req, eleven, "/speech-to-text", form)
  ).json();
  let last = "";
  return text(
    result.words
      ?.map((w: { speaker_id: string; text: string; start: number }) => {
        let prefix = "";
        if (w.speaker_id && last !== w.speaker_id) {
          last = w.speaker_id;
          prefix = "\n[" + Math.floor(w.start) + " s · " + last + "] ";
        }
        return prefix + w.text;
      })
      .join("") || result.text,
  );
}
async function video(req: Request, g: Generation) {
  const path = (value: string) => {
    const url = new URL(value, router);
    if (
      url.origin !== "https://openrouter.ai" ||
      !/^\/api\/v1\/videos\/[\w-]+(\/content)?$/.test(url.pathname)
    )
      throw new Failure("Ruta de vídeo no válida.");
    return url.pathname.slice(7) + url.search;
  };
  if (!g.job) {
    const result = await (
      await call(req, router, "/videos", {
        model: g.model,
        prompt: g.prompt,
        ...(g.file
          ? {
              frame_images: [
                {
                  frame_type: "first_frame",
                  image_url: { url: g.file },
                  type: "image_url",
                },
              ],
            }
          : {}),
      })
    ).json();
    path(result.polling_url);
    return Response.json({ job: result.polling_url });
  }
  const result = await (await call(req, router, path(g.job))).json();
  if (["failed", "cancelled", "expired"].includes(result.status))
    throw new Failure("No se pudo completar el vídeo.");
  if (result.status !== "completed") return Response.json({ job: g.job });
  return binary(
    g,
    await call(req, router, path(result.unsigned_urls[0])),
    "video/mp4",
  );
}
async function conversation(req: Request, g: Generation) {
  const { mode, model, prompt, file } = g;
  const direct = !model.includes("/");
  if (mode === "Imagen" && direct) {
    let body: FormData | Record<string, unknown> = {
      model,
      prompt,
      n: 1,
      size: "1024x1024",
    };
    if (file) {
      body = new FormData();
      body.append("model", model);
      body.append("prompt", prompt);
      body.append("image", upload(g));
    }
    const json = await (
      await call(
        req,
        openai,
        file ? "/images/edits" : "/images/generations",
        body,
      )
    ).json();
    if (!json.data?.[0]?.b64_json) throw new Failure("Imagen no disponible.");
    return save(g, "image/png", Buffer.from(json.data[0].b64_json, "base64"));
  }
  const instruction =
    mode === "Código"
      ? "Crea un único HTML completo con CSS y JS internos sin recursos ni red externos. Devuelve solo el HTML."
      : mode === "PDF"
        ? "Crea un documento listo para imprimir, con título, secciones y conclusiones. Texto sin Markdown."
        : mode === "Estudio"
          ? "Prepara un repaso, preguntas de autoevaluación y respuestas al final. Identifica lagunas."
          : "Ayuda a desarrollar productos digitales. Responde en el idioma del usuario.";
  const context = instruction + "\n" + g.context;
  const history = g.history.map(({ role, content }) => ({ role, content }));
  const pdf = file?.startsWith("data:application/pdf");
  if (direct) {
    const input = [
      ...history,
      {
        role: "user",
        content: file
          ? [
              { type: "input_text", text: prompt },
              pdf
                ? {
                    type: "input_file",
                    filename: "archivo.pdf",
                    file_data: file,
                  }
                : { type: "input_image", image_url: file },
            ]
          : prompt,
      },
    ];
    const result = await (
      await call(req, openai, "/responses", {
        model,
        input,
        store: false,
        instructions: context,
        ...(g.web ? { tools: [{ type: "web_search" }] } : {}),
        ...(g.reason ? { reasoning: { effort: "high" } } : {}),
      })
    ).json();
    return text(
      result.output
        ?.flatMap(
          (o: { content?: { text: string }[] }) =>
            o.content?.map((c) => c.text) || [],
        )
        .join("\n"),
    );
  }
  const content = file
    ? [
        { type: "text", text: prompt },
        pdf
          ? { type: "file", file: { filename: "archivo.pdf", file_data: file } }
          : { type: "image_url", image_url: { url: file } },
      ]
    : prompt;
  const result = await (
    await call(req, router, "/chat/completions", {
      model: model + (g.web ? ":online" : ""),
      messages: [
        ...(mode === "Imagen" ? [] : [{ role: "system", content: context }]),
        ...history,
        { role: "user", content },
      ],
      ...(g.reason ? { reasoning: { effort: "high" } } : {}),
      ...(mode === "Imagen"
        ? {
            modalities: model.startsWith("google/")
              ? ["image", "text"]
              : ["image"],
          }
        : {}),
    })
  ).json();
  const answer = result.choices?.[0]?.message;
  if (mode !== "Imagen") return text(answer?.content);
  const match = answer?.images?.[0]?.image_url?.url?.match(
    /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/,
  );
  if (!match) throw new Failure("El modelo no devolvió imagen.");
  return save(g, match[1], Buffer.from(match[2], "base64"));
}
export async function POST(req: Request) {
  try {
    const data = generate.safeParse(await readJsonBody(req, 17000000));
    if (!data.success)
      return bad("Revisa el contenido, modelo y tamaño de la petición.");
    const g = data.data;
    if (
      g.file &&
      !/^data:(image\/(jpeg|webp|png)|application\/pdf|audio\/(webm|mp3|ogg|wav|x-wav|mpeg|mp4)|video\/(mp4|webm));base64,[a-zA-Z0-9+/]+=*$/.test(
        g.file,
      )
    )
      return bad("Tipo de archivo no admitido.");
    if (g.reason && !g.model.includes("/") && !g.model.startsWith("gpt-5"))
      return bad(
        "Para razonar selecciona GPT-5 mini o un modelo compatible de OpenRouter.",
      );
    if (
      g.file &&
      ["Imagen", "Vídeo"].includes(g.mode) &&
      !g.file.startsWith("data:image/")
    )
      return bad("Adjunta una imagen.");
    if (g.mode === "Vídeo") return await video(req, g);
    if (
      [
        "Voz",
        "Música",
        "Efectos",
        "Transcribir",
        "Cambiar voz",
        "Doblaje",
      ].includes(g.mode)
    )
      return await sound(req, g);
    return await conversation(req, g);
  } catch (e) {
    return (
      jsonBodyErrorResponse(e) ??
      (e instanceof Failure
        ? bad(e.message, e.status)
        : bad(
            "No se pudo completar la operación. Comprueba la conexión y el proveedor.",
            502,
          ))
    );
  }
}
