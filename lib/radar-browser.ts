import { buildAdsLibraryUrl, dateScore, type RawRadar } from "./radar";

type Card = NonNullable<RawRadar["ads"]>[number];
let executable: Promise<string> | undefined;

// Runs in the public library page. Keep this function self-contained.
function visibleCards() {
  if (!document.body) return { cards: [], total: null, empty: false };
  const text = document.body.innerText;
  const count = text.match(
    /(?:^|\n)\s*~?\s*([\d.,\s]+)\s+(?:resultados?|results?)\b/i,
  );
  const cards: Card[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const labels =
    /(?:Identificação da biblioteca|Library ID|Identificador de la biblioteca|ID de la biblioteca)\s*:/i;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!labels.test(n.nodeValue || "")) continue;
    let box = n.parentElement;
    while (box && box !== document.body) {
      const lines = box.innerText
        .replaceAll("\u200b", "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const index = lines.findIndex((l) =>
        /^(Patrocinado|Sponsored|Publicidad)$/i.test(l),
      );
      if (index > 0) {
        const ids = lines.filter((l) => labels.test(l));
        const id = ids[0]?.match(/:\s*(\d{5,})/)?.[1];
        if (!id || ids.length !== 1) break;
        const day = lines.find((l) =>
          /Veiculação iniciada em|En circulación desde el|Started running on/i.test(
            l,
          ),
        );
        const video = box.querySelector("video");
        const videoUrl = video?.currentSrc || video?.src;
        const image =
          video?.poster ||
          Array.from(box.querySelectorAll("img"))
            .filter((i) => i.width >= 120 || i.naturalWidth >= 300)
            .sort((a, b) => b.width - a.width)[0]?.src;
        const links = Array.from(
          box.querySelectorAll("a[href]"),
          (a) => (a as HTMLAnchorElement).href,
        );
        const landingPages: string[] = [];
        for (const link of links) {
          try {
            let u = new URL(link);
            if (
              u.hostname === "l.facebook.com" ||
              u.hostname === "lm.facebook.com"
            )
              u = new URL(u.searchParams.get("u") || "");
            if (
              !/^https?:$/.test(u.protocol) ||
              /(^|\.)(facebook\.com|instagram\.com|fbcdn\.net)$/.test(
                u.hostname,
              )
            )
              continue;
            landingPages.push(u.href.slice(0, 1800));
            break;
          } catch {
            continue;
          }
        }
        const cta = lines.find((l) =>
          /^(Saiba mais|Comprar agora|Inscrever-se|Baixar|Enviar mensagem|Learn more|Shop now|Sign up|Download|Más información|Comprar|Descargar)$/i.test(
            l,
          ),
        );
        const videos = videoUrl?.startsWith("https://")
          ? [videoUrl.slice(0, 2700)]
          : [];
        const images = image?.startsWith("https://")
          ? [image.slice(0, 2700)]
          : [];
        cards.push({
          libraryId: id,
          advertiser: lines[index - 1].slice(0, 200),
          startedAt: day
            ?.replace(
              /^.*?(?:Veiculação iniciada em|En circulación desde el|Started running on)\s*/i,
              "",
            )
            .slice(0, 60),
          cta,
          copyPreview: lines
            .slice(index + 1)
            .filter((l) => l !== cta)
            .join("\n")
            .slice(0, 2600),
          creativeType: video
            ? "vídeo"
            : images.length
              ? "imagem"
              : "não identificado",
          images,
          videos,
          landingPages,
        });
        break;
      }
      box = box.parentElement;
    }
  }
  return {
    cards,
    total: count ? Number(count[1].replace(/\D/g, "")) : null,
    empty:
      /nenhum resultado|não encontramos (?:nenhum )?resultado|no results found|no se (?:han )?encontrado resultados/i.test(
        text,
      ),
  };
}

function summarize(cards: Card[], total: number | null): RawRadar {
  const dates = cards
    .map((c) => c.startedAt)
    .filter((d): d is string => dateScore(d) > 0)
    .sort((a, b) => dateScore(a) - dateScore(b));
  const counts = new Map<string, number>();
  for (const c of cards)
    if (c.advertiser)
      counts.set(c.advertiser, (counts.get(c.advertiser) || 0) + 1);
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
    await page.goto(buildAdsLibraryUrl(keyword, country), {
      waitUntil: "domcontentloaded",
      timeout: 25000,
    });
    const end = Date.now() + 46000;
    const cards = new Map<string, Card>();
    let total: number | null = null,
      lastGrowth = Date.now();
    while (Date.now() < end && cards.size < 180) {
      await new Promise((r) => setTimeout(r, 1300));
      const view = await page.evaluate(visibleCards).catch((e: Error) => {
        if (e.message.includes("Execution context was destroyed")) return null;
        throw e;
      });
      if (!view) continue;
      total = view.total ?? total;
      const previous = cards.size;
      for (const ad of view.cards)
        if (ad.libraryId) cards.set(ad.libraryId, ad);
      if (cards.size > previous) lastGrowth = Date.now();
      if (!cards.size && (view.empty || total === 0)) return summarize([], 0);
      if (
        cards.size &&
        ((total && cards.size >= total) || Date.now() - lastGrowth > 8500)
      )
        break;
      if (!cards.size && Date.now() - lastGrowth > 16000) break;
      await page.evaluate(() =>
        window.scrollBy(0, Math.max(850, window.innerHeight * 1.8)),
      );
    }
    if (!cards.size) throw Error("META_NO_READABLE_CARDS");
    return summarize([...cards.values()].slice(0, 180), total);
  } finally {
    await browser.close();
  }
}
