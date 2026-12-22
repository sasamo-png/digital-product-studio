import { dateScore, radarSample, type RawRadar } from "./radar";



type Card = NonNullable<RawRadar["ads"]>[number];


export function summarize(cards: Card[], total: number | null): RawRadar {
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
