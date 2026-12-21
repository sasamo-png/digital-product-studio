// Test-only fetch stub. Loaded exclusively by the disposable Docker test server.
const fetchReal = global.fetch;
global.fetch = async (url, options) => {
  if (!String(url).startsWith("https://")) return fetchReal(url, options);
  const u = new URL(url);
  if (
    !["api.openai.com", "openrouter.ai", "api.elevenlabs.io"].includes(u.host)
  )
    throw Error("Unexpected external URL");
  const key = options?.headers?.get?.(
    u.host === "api.elevenlabs.io" ? "xi-api-key" : "Authorization",
  );
  if (!key?.endsWith("fixture-" + u.host))
    return Response.json({}, { status: 401 });
  const path = u.pathname;
  if (path.endsWith("/responses"))
    return Response.json({
      output: [{ content: [{ text: "Respuesta local de OpenAI" }] }],
    });
  if (path.endsWith("/chat/completions"))
    return Response.json({
      choices: [{ message: { content: "Respuesta local de OpenRouter" } }],
    });
  if (path.includes("/images/"))
    return Response.json({ data: [{ b64_json: "ZmFrZQ==" }] });
  if (path.endsWith("/speech-to-text"))
    return Response.json({
      words: [{ text: "Hola", start: 1, speaker_id: "A" }],
    });
  if (path.endsWith("/videos"))
    return Response.json({
      polling_url: "https://openrouter.ai/api/v1/videos/test",
    });
  if (path.endsWith("/videos/test"))
    return Response.json({
      status: "completed",
      unsigned_urls: [
        "https://openrouter.ai/api/v1/videos/test/content?index=0",
      ],
    });
  if (path.endsWith("/dubbing")) return Response.json({ dubbing_id: "test" });
  if (path.endsWith("/dubbing/test"))
    return Response.json({ status: "dubbed" });
  if (
    /(\/content|\/speech|\/music|\/text-to-speech\/coral|\/speech-to-speech\/coral|\/sound-generation|\/audio\/es)$/.test(
      path,
    )
  )
    return new Response("fake");
  return Response.json({}, { status: 422 });
};
