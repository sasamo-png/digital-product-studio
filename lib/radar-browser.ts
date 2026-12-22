import { buildAdsLibraryUrl, dateScore, radarSample, type RawRadar, type RadarScan } from "./radar";

import { browseAds } from "./radar-scroll.mjs";

type Card = NonNullable<RawRadar["ads"]>[number];
let executable: Promise<string> | undefined;

function summarize(cards: Card[], total: number | null): RawRadar {
  const dates = cards
    .map((c) => c.startedAt)
    .filter((d): d is string => dateScore(d) > 0)
    .sort((a, b) => dateScore(a) - dateScore(b));
  const { counts } = radarSample(cards);
  const pageName = Array.from(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const sample = cards
    .map((c) => c.copyPreview)
    .join(" ")
    .toLowerCase();
  const topics: Record<string, RegExp> = {
    relacionamento: /\b(dating|love|amor|namoro|pareja|citas)\b/g,
    finanças: /\b(dinheiro|finanzas|inversión|renda|investimento|loan)\b/g,
    saúde: /\b(salud|saúde|health|wellness|saludable)\b/g,
    beleza: /\b(beleza|belleza|skincare|makeup)\b/g,
    "educação infantil": /\b(crianças|niños|kids|childhood|infantil)\b/g,
    "marketing digital":
      /\b(marketing|copywriting|ventas|leads|infoproducto)\b/g,
    emagrecimento: /\b(peso|gordura|dieta|weight|fitness)\b/g,
    pets: /\b(pet|pets|gatos|mascotas|cães|perros)\b/g,
    "esporte / luta": /\b(mma|jiu-jitsu|boxeo|boxe|muay thai)\b/g,
  };
  let niche = "não identificado",
    best = 0;
  for (const [key, re] of Object.entries(topics)) {
    const hits = sample.match(re)?.length || 0;
    if (hits > best) {
      niche = key;
      best = hits;
    }
  }
  const media = cards.filter(
    (c) => c.videos?.length || c.images?.length,
  ).length;
  const reasons: string[] = [];
  let score = 0;
  if (total) {
    score += total >= 50 ? 30 : total >= 15 ? 20 : 10;
    reasons.push("Volumen activo estimado por Meta");
  }
  if (cards.length >= 3) {
    score += cards.length >= 10 ? 25 : 15;
    reasons.push("Varias creatividades identificadas");
  }
  if (media) {
    score += media >= 5 ? 15 : 8;
    reasons.push("Multimedia disponible");
  }
  if (dates.length) {
    score += dates[0] !== dates.at(-1) ? 30 : 15;
    reasons.push("Fechas de inicio disponibles");
  }
  return {
    ok: true,
    pageName,
    niche,
    activeResultsCount: total,
    ads: cards,
    adsExtracted: cards.length,
    oldestAdDate: dates[0],
    newestAdDate: dates.at(-1),
    analyzedAt: new Date().toISOString(),
    validation: {
      score,
      status:
        score >= 75
          ? "Oferta forte para monitorar"
          : score >= 45
            ? "Oferta promissora, precisa acompanhar"
            : "Dados insuficientes, monitorar manualmente",
      reasons,
    },
  };
}

export async function scanLibrary(
  keyword: string,
  country: string,
  minimum: number,
): Promise<RawRadar> {
  const [{ default: chromium }, { default: puppeteer }] = await Promise.all([
    import("@sparticuz/chromium"),
    import("puppeteer-core"),
  ]);
  chromium.setGraphicsMode = false;
  executable ??= chromium.executablePath().catch((e) => {
    executable = undefined;
    throw e;
  });
  const executablePath = await executable;
  const browser = await puppeteer.launch({
    executablePath,
    headless: "shell",
    pipe: true,
    timeout: 16000,
    protocolTimeout: 20000,
    args: [
      "--no-sandbox",
      "--no-zygote",
      "--single-process",
      "--disable-software-rasterizer",
      "--window-size=1365,1050",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--lang=pt-BR",
    ],
    env: {
      HOME: "/tmp",
      PATH: process.env.PATH,
      LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
      FONTCONFIG_PATH: process.env.FONTCONFIG_PATH,
    },
    defaultViewport: null,
  });
  try {
    // Use the initial tab in the serverless process. A second renderer can
    // exhaust the process limit before Chromium has attached its first frame.
    const page = (await browser.pages())[0] ?? (await browser.newPage());
    for (let attempt = 0; ; attempt++) {
      try {
        page.mainFrame();
        break;
      } catch (error) {
        if (attempt >= 30 || page.isClosed() || !browser.connected) throw error;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    await page.setExtraHTTPHeaders({
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    });
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const allowed =
        /^https:\/\/(?:[\w-]+\.)*(?:facebook\.com|fbcdn\.net|facebook\.net)\//i.test(
          request.url(),
        );
      void (
        allowed && request.resourceType() !== "media"
          ? request.continue()
          : request.abort()
      ).catch(() => {});
    });
    const {cards, total, scan} = await browseAds(page, buildAdsLibraryUrl(keyword, country), minimum);
    return {...summarize(cards,total),scan:scan as RadarScan};
  } finally {
    await browser.close();
  }
}
