import { collectAds, readGroups } from "../lib/radar-scroll.mjs";
import { expect, test } from "@playwright/test";
import { buildAdsLibraryUrl, serializeRadar } from "../lib/radar";

test("El mínimo solo filtra la muestra y no obliga a repetir la búsqueda", async ({
  page,
}) => {
  let searches = 0;
  await page.route("**/api/radar", async (route) => {
    searches++;
    const { keyword, country, minAds } = route.request().postDataJSON();
    expect([keyword, country, minAds]).toEqual(["quiz.app", "ALL", 50]);
    await route.fulfill({
      json: serializeRadar({
        ok: true,
        activeResultsCount: 900,
        ads: [
          {
            advertiser: "Ejemplo",
            libraryId: "123456789",
            copyPreview: "Mi anuncio",
          },
        ],
      }),
    });
  });
  await page.goto("/radar");
  await page.locator("#kw").fill("quiz.app");
  await expect(page.locator("#minAds")).toHaveValue("50");
  await page.getByRole("button", { name: "Analizar", exact: true }).click();
  await expect(
    page.getByText(/Ningún anunciante alcanza el mínimo de 50/),
  ).toBeVisible();
  await page.getByRole("button", { name: /Mostrar todos los anuncios/ }).click();
  await expect(page.getByText("Mi anuncio", { exact: true })).toBeVisible();
  expect(searches).toBe(1);
});

test("Una caída conserva la consulta original en la Biblioteca de Meta", async ({
  page,
}) => {
  await page.route("**/api/radar", (route) =>
    route.fulfill({ status: 503, json: { error: "Servicio no disponible" } }),
  );
  await page.goto("/radar");
  await page.locator("#kw").fill("quiz.app & viajes");
  await page.locator("#country").selectOption("AR");
  await page.getByRole("button", { name: "Analizar", exact: true }).click();
  await expect(page.getByText("Servicio no disponible")).toBeVisible();
  await page.locator("#kw").fill("otro");
  await expect(
    page.getByRole("link", { name: /en la Biblioteca de Meta/ }),
  ).toHaveAttribute("href", buildAdsLibraryUrl("quiz.app & viajes", "AR"));
});

test("El radar requiere autenticación y valida el país antes de consultar", async ({
  request,
}) => {
  expect(
    (
      await fetch("http://127.0.0.1:3321/api/radar", {
        method: "POST",
        headers: { Authorization: "Bearer invalid" },
      })
    ).status,
  ).toBe(401);
  expect(
    (
      await request.post("/api/radar", {
        data: { keyword: "quiz.app", country: "***" },
      })
    ).status(),
  ).toBe(400);
  const { ads } = serializeRadar({
    ads: [
      { landingPages: ["javascript:void(0)"], images: ["data:text/html,"] },
    ],
  });
  expect(ads[0].landing).toBeNull();
  expect(ads[0].image).toBeNull();
});

test("Cuenta grupos activos una sola vez y separa páginas homónimas", () => {
  const result=serializeRadar({ads:[
   {advertiser:"Marca",advertiserId:"12345",libraryId:"11111",activeAds:35},
   {advertiser:"Marca",advertiserId:"12345",libraryId:"11111",activeAds:35},
   {advertiser:"Marca",advertiserId:"12345",libraryId:"22222",activeAds:15},
   {advertiser:"Marca",advertiserId:"67890",libraryId:"33333",activeAds:10}
  ]});
  expect(result.adsExtracted).toBe(3);
  expect(result.ads.filter(a=>a.advertiser==="Marca · 12345").reduce((n,a)=>n+a.activeAds,0)).toBe(50);
  expect(result.ads[2].advertiser).toBe("Marca · 67890");
});

test("Fusiona una ficha visible con los anuncios que comparten creatividad",()=>{
  const {cards,add}=collectAds();
  add({libraryId:"10203",activeAds:1,advertiser:"Marca"});
  const group=readGroups(JSON.stringify({
    collated_results:[{ad_archive_id:"10204",page_name:"Marca",is_active:true},{ad_archive_id:"10203",page_name:"Marca",is_active:true}],collation_count:50
  }))[0];
  add(group);
  add(group);
  expect(cards.size).toBe(1);
  expect(cards.get("10203").activeAds).toBe(50);
});
