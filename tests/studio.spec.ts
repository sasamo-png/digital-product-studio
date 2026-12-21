import { expect, test } from "@playwright/test";
test("Acceso privado y rechazo de peticiones ajenas", async ({ request }) => {
  for (const path of ["/", "/api/studio", "/api/health", "/dashboard"])
    expect((await fetch("http://127.0.0.1:3321" + path)).status).toBe(401);

  expect((await request.get("/api/health")).ok()).toBe(true);
  expect(
    (
      await request.post("/api/studio", {
        headers: { origin: "https://example.org" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/products", {
        data: { title: "ü".repeat(44000) },
      })
    ).status(),
  ).toBe(413);
  const result = await request.post("/api/studio/generate", {
    data: { mode: "Chat", model: "gpt-4.1", prompt: "Prueba" },
  });
  expect(result.status()).toBe(400);
  expect(await result.text()).toContain("clave");
});
test("Memoria compartida, protección de revisiones y borrado", async ({
  request,
}) => {
  const path = "/api/studio";
  const data = {
    kind: "memory",
    title: "Prueba",
    data: { body: "Usar un tono cercano" },
  };
  const a = await (await request.post(path, { data })).json();
  expect(a.revision).toBe(1);
  const b = await (
    await request.post(path, { data: { ...a, title: "Revisión" } })
  ).json();
  expect(b.revision).toBe(2);
  expect((await request.post(path, { data: a })).status()).toBe(409);
  expect((await request.delete(path, { data: a })).status()).toBe(409);
  expect((await request.delete(path, { data: b })).status()).toBe(200);
});
test.beforeEach(async ({ page }) => {
  await page.route("**/api/studio/models", (r) => r.fulfill({ json: [] }));
});
test("Interfaz adaptable y todos los módulos", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByText("Sincronizado")).toBeVisible();
  await page.screenshot({ path: "release/desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "release/mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Mostrar menú" }).click();
  const links = await page
    .locator("nav a")
    .evaluateAll((a) => a.map((x) => x.getAttribute("href")!));
  expect(links.length).toBeGreaterThan(12);
  for (const url of links) {
    const r = await page.goto(url);
    expect(r?.ok(), url).toBeTruthy();
    await expect(page.locator("main h1").first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      url,
    ).toBeLessThanOrEqual(391);
  }
  expect(errors).toEqual([]);
});
test("Comparación simulada, voto, recuperación y chat temporal", async ({
  page,
  request,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("dps.openai.key", "prueba-local"),
  );
  await page.route("**/api/studio", async (route) => {
    if (
      route.request().method() === "POST" &&
      !route.request().postDataJSON().id
    )
      await new Promise((resolve) => setTimeout(resolve, 360));
    await route.continue();
  });
  await page.route("**/api/studio/generate", (r) =>
    r.fulfill({
      json: { text: "Propuesta de " + r.request().postDataJSON().model },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Comparar", exact: true }).click();
  await page
    .getByLabel("Mensaje", { exact: true })
    .fill("Dos opciones de prueba");
  await page.getByLabel("Enviar", { exact: true }).click();
  await expect(page.getByText("Elegir", { exact: true })).toHaveCount(2);
  const updated = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/studio") &&
      r.request().method() === "POST" &&
      r.status() === 200,
  );
  await page.getByText("Elegir", { exact: true }).first().click();
  const item = await (await updated).json();
  await page.goto("/?id=" + item.id);
  await expect(page.getByText("Elegida", { exact: true })).toBeVisible();
  await page.getByText("Nuevo chat").click();
  await page.getByLabel("Temporal").check();
  await page.getByLabel("Mensaje", { exact: true }).fill("Privado de prueba");
  await page.getByLabel("Enviar", { exact: true }).click();
  await expect(page.getByText("Privado de prueba")).toBeVisible();
  expect(await (await request.get("/api/studio")).text()).not.toContain(
    "Privado de prueba",
  );
  await request.delete("/api/studio", { data: item });
});
test("Guardar flujo, agregar paso y recargar", async ({ page, request }) => {
  await page.goto("/flujos");
  await page.getByText("Añadir paso").click();
  await page.getByLabel("Instrucciones 3").fill("Genera un título");
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/studio") && r.status() === 201,
  );
  await page.getByText("Guardar flujo").click();
  const item = await (await response).json();
  await page.reload();
  await expect(page.getByText(/3 pasos/)).toBeVisible();
  await request.delete("/api/studio", { data: item });
});

test("Producto y agente aportan contexto al chat", async ({ page }) => {
  await page.goto("/product-builder");
  await page.getByPlaceholder("Nombre del producto").fill("Taller de cocina");
  await page
    .getByPlaceholder("Promesa, beneficios y público")
    .fill("Cocina rápida");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await page.getByText("Abrir en el estudio").first().click();
  await expect(
    page.getByLabel("Producto", { exact: true }).locator("option:checked"),
  ).toHaveText("Taller de cocina");
  await page
    .getByLabel("Agente", { exact: true })
    .selectOption({ label: "Redactor de ventas" });
  await page.getByLabel("Mensaje", { exact: true }).fill("Presenta el taller");
  await page.getByLabel("Enviar", { exact: true }).click();
  await expect(page.locator(".studio [role=alert]")).toContainText(
    "Configura tu clave",
  );
  await page.goto("/settings");
  await page.addInitScript(() =>
    localStorage.setItem("dps.openai.key", "fixture-api.openai.com"),
  );
  await page.goto("/product-builder");
  await page.getByText("Abrir en el estudio").first().click();
  await expect(
    page.getByLabel("Producto", { exact: true }).locator("option:checked"),
  ).toHaveText("Taller de cocina");
  await page
    .getByLabel("Agente", { exact: true })
    .selectOption({ label: "Redactor de ventas" });
  await page.getByLabel("Mensaje", { exact: true }).fill("Presenta el taller");
  const generation = page.waitForRequest((r) =>
    r.url().endsWith("/api/studio/generate"),
  );
  await page.getByLabel("Enviar", { exact: true }).click();
  const data = (await generation).postDataJSON();
  expect(data.context).toContain("Cocina rápida");
  expect(data.context).toContain("Escribe copy");
  await expect(page.getByText("Respuesta local de OpenAI")).toBeVisible();
});
