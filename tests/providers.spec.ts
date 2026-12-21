import { expect, test } from "@playwright/test";
test("Contratos de IA con proveedores simulados en el servidor", async ({
  request,
}) => {
  test.skip(
    process.env.DPS_FIXTURES !== "1",
    "Requiere el servidor aislado de pruebas",
  );
  const url = "/api/studio/generate";
  const results: string[] = [];
  try {
    for (const [mode, model, expected] of [
      ["Chat", "gpt-4.1-mini", "OpenAI"],
      ["Código", "anthropic/mock", "OpenRouter"],
      ["PDF", "gpt-4.1-mini", "OpenAI"],
      ["Estudio", "google/mock", "OpenRouter"],
      ["Imagen", "gpt-image-1", ""],
      ["Vídeo", "google/mock", ""],
      ["Voz", "openai", ""],
      ["Voz", "eleven", ""],
      ["Transcribir", "eleven", "Hola"],
      ["Cambiar voz", "eleven", ""],
      ["Efectos", "eleven", ""],
      ["Música", "eleven", ""],
      ["Doblaje", "eleven", ""],
    ]) {
      const headers: Record<string, string> = model.includes("/")
        ? { "x-router-key": "fixture-openrouter.ai" }
        : model === "eleven"
          ? { "x-eleven-key": "fixture-api.elevenlabs.io" }
          : { "x-openai-key": "fixture-api.openai.com" };
      const data = {
        mode,
        model,
        prompt: "Prueba de " + mode,
        file: ["Cambiar voz", "Transcribir", "Doblaje"].includes(mode)
          ? "data:audio/mpeg;base64,ZmFrZQ=="
          : mode === "PDF"
            ? "data:application/pdf;base64,ZmFrZQ=="
            : undefined,
      };
      let r = await request.post(url, { data, headers });
      let result = await r.json();
      if (result.job) {
        r = await request.post(url, {
          headers,
          data: { ...data, job: result.job },
        });
        result = await r.json();
      }
      expect(r.ok(), mode + " " + JSON.stringify(result)).toBeTruthy();
      if (expected) expect(result.text).toContain(expected);
      else {
        expect(result.url).toContain("/api/studio?media=");
        results.push(result.url.split("=")[1]);
        expect(await (await request.get(result.url)).text()).toBe("fake");
      }
    }
  } finally {
    const items = (await (await request.get("/api/studio")).json()).items;
    for (const item of items)
      if (results.includes(item.id))
        await request.delete("/api/studio", {
          data: { id: item.id, revision: item.revision },
        });
  }
});
