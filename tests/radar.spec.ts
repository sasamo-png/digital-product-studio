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

test("La búsqueda en el NAS se recupera al recargar y se puede detener",async({page})=>{
  const job={id:"7b37fe0a-372d-439f-a8b7-d25bfce176e8",keyword:"quiz.app",country:"ALL",minAds:50,
    created:Date.now()-180000,updated:Date.now(),status:"running",
    progress:{unique:405,scrolls:302,best:47,country:"BR",media:"all"}};
  let cancelled=false;
  await page.route("**/api/radar*", async route=>{
    const req=route.request();
    if(req.method()==="POST"){
      expect(req.postDataJSON()).toEqual({op:"cancel",id:job.id});
      cancelled=true;
    }
    await route.fulfill({json:{job:cancelled?{...job,status:"cancelled"}:job}});
  });
  await page.goto("/radar");
  await expect(page.getByText(/405 fichas únicas/)).toBeVisible();
  await page.reload();
  await expect(page.locator("#kw")).toHaveValue("quiz.app");
  await page.getByRole("button",{name:"Detener búsqueda"}).click();
  await expect(page.getByText("Búsqueda detenida.")).toBeVisible();
  expect(cancelled).toBe(true);
});
test("El navegador sin enlace de NAS no puede suministrar resultados",async({request})=>{
  for(const op of ["claim","progress","fault","done"]){
    expect((await request.post("/api/radar",{data:{op}})).status()).toBe(403);
  }
});
test("Una consulta aceptada devuelve el resultado del mismo trabajo",async({page})=>{
  const job={id:"aafb4418-3c42-4a61-a83d-a326f344a46a",keyword:"quiz.app",country:"ALL",minAds:50,
    created:Date.now(),updated:Date.now(),status:"queued"};
  let started=false;
  await page.route("**/api/radar*", async route=>{
    if(route.request().method()==="POST"){
      started=true;
      return route.fulfill({status:202,json:{job}});
    }
    return route.fulfill({json:{job:!started?null:{...job,status:"done",result:serializeRadar({
      ads:[{libraryId:"4444444",advertiser:"Ejemplo",activeAds:51}],
      scan:{executor:"NAS",minimum:50,stop:"target",scrolls:180}
    })}}});
  });
  await page.goto("/radar");
  await page.locator("#kw").fill("quiz.app");
  await page.getByRole("button",{name:"Analizar",exact:true}).click();
  await expect(page.getByText(/NAS · Se alcanzó el objetivo/)).toBeVisible({timeout:12000});
  await expect(page.getByText(/180 desplazamientos/)).toBeVisible();
});
