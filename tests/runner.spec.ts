import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";

test("El NAS reserva una sola ejecución, encadena pasos y no expone la clave", async ({
  request,
}) => {
  test.skip(process.env.DPS_FIXTURES !== "1");
  const api = "/api/automation",
    tick = api + "/tick";
  const headers = {
    "x-studio-runner": createHmac("sha256", Buffer.from("ab".repeat(32), "hex"))
      .update("studio-tick-v1")
      .digest("hex"),
  };
  expect((await request.post(tick)).status()).toBe(403);
  expect((await request.post(tick, { headers })).ok()).toBeTruthy();
  const data = {
    kind: "flow",
    title: "Prueba NAS",
    data: {
      steps: [
        { mode: "Plantilla", body: "Hora {{hora}}" },
        { mode: "Chat", body: "Resume" },
      ],
      next: new Date(Date.now() - 7200000).toISOString(),
      interval: 60,
    },
  };
  expect((await request.post("/api/studio", { data })).status()).toBe(400);
  const secret = "fixture-api.openai.com";
  expect(
    (await request.post(api, { data: { id: "OpenAI", secret } })).ok(),
  ).toBeTruthy();
  const r = await request.post("/api/studio", { data });
  expect(r.status()).toBe(201);
  const flow = await r.json();
  const res = await Promise.all([
    request.post(tick, { headers }),
    request.post(tick, { headers }),
  ]);
  for (const x of res) expect(x.ok()).toBeTruthy();
  const state = await (await request.get(api)).json();
  expect(JSON.stringify(state)).not.toContain(secret);
  expect(state.runs).toHaveLength(1);
  expect(state.runs[0].status).toBe("Completado");
  const { items } = await (await request.get("/api/studio")).json();
  expect(
    Date.parse(items.find((x: { id: string }) => x.id === flow.id).data.next),
  ).toBeGreaterThan(Date.now());
  const result = items.find(
    (x: { title: string }) => x.title === "Prueba NAS · 2",
  );
  expect(result.data.messages[0].content).toMatch(/Hora \d\d:\d\d/);
  expect(result.data.messages[1].content).toContain("Respuesta local");
  for (const item of items.filter((x: { title: string }) =>
    x.title.startsWith("Prueba NAS"),
  ))
    await request.delete("/api/studio", { data: item });
  await request.post(api, { data: { id: "OpenAI", secret: null } });
});

test("Catálogo privado, importación repetible y variables en el chat", async ({
  request,
  page,
}) => {
  const data = [
    { kind: "prompt", title: "Prueba de catálogo", body: "Plan para [TEMA]" },
  ];
  for (const count of [1, 0])
    expect(
      await (await request.post("/api/resources", { data })).json(),
    ).toEqual({ count });
  await page.goto("/recursos");
  await page.getByText("Prueba de catálogo").click();
  await page.getByLabel("TEMA", { exact: true }).fill("ventas");
  await page.getByText("Usar en el chat").click();
  await expect(page.getByLabel("Mensaje", { exact: true })).toHaveValue(
    "Plan para ventas",
  );
  const [item] = await (await request.get("/api/resources")).json();
  await request.delete("/api/resources?id=" + item.id);
});

test("Importar un flujo solo abre el borrador y descarta la programación", async ({
  page,
}) => {
  await page.goto("/flujos");
  await page
    .getByLabel("Importar flujo")
    .setInputFiles({
      name: "flow.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          kind: "flow",
          title: "Borrador",
          data: {
            steps: [{ mode: "Plantilla", body: "Lanzamiento {{fecha}}" }],
            next: "2027-01-02T15:35:00.000Z",
            interval: 60,
          },
        }),
      ),
    });
  await expect(page.getByLabel("Nombre del flujo")).toHaveValue("Borrador");
  await expect(page.getByLabel("Instrucciones 1")).toHaveValue(
    "Lanzamiento {{fecha}}",
  );
  await expect(page.getByLabel("Programar")).toHaveValue("");
  await expect(page.getByLabel("Frecuencia")).toHaveValue("0");
});
