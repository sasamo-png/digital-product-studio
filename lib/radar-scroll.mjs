// JP Radar · lector compartido por Digital Product Studio y el microservicio.
// Runs in the public library page. Keep this function self-contained.
function visibleCards() {
  if (!document.body) return { cards: [], total: null, empty: false };
  const text = document.body.innerText;
  const count = text.match(
    /(?:^|\n)\s*~?\s*([\d.,\s]+)\s+(?:resultados?|results?)\b/i,
  );
  const cards = [];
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
        const header = lines.slice(0,index-1).join(" ");
        if (/\b(inativo|inactive|inactivo)\b/i.test(header)) break;
        // Only trust the library's header above the copy, not numbers inside an ad.
        const grouped = header.match(/(\d[\d.,]*)\s+(?:anúncios usam (?:esse|este)|ads use this|anuncios (?:usan|utilizan) (?:este|el mismo))/i);
        const activeAds = grouped ? Number(grouped[1].replace(/\D/g,"")) || 1 : 1;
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
          (a) => a.href,
        );
        const landingPages = [];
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
          activeAds,
          advertiserId: links.map(link=>link.match(/^https:\/\/(?:www\.)?facebook\.com\/(?:profile\.php\?id=)?(\d{5,})(?:[/?&#]|$)/)?.[1]).find(Boolean),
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


// Keep only public ad fields from the library's own result pages.
export function readGroups(text) {
  const result = [];
  const payload=text.replace(/^\s*for\s*\(;;\);/,"").trim();
  for (const line of payload.split(/\r?\n/)) {
    let data;
    try { data = JSON.parse(line.replace(/^\s*for\s*\(;;\);/, "")); } catch { continue; }
    const pending=[data];
    while(pending.length){
      const node=pending.pop();
      if(!node || typeof node!=="object") continue;
      const group=node.collated_results ?? node.collatedResults;
      if(!Array.isArray(group)){
        for(const child of Object.values(node)) if(child && typeof child==="object") pending.push(child);
        continue;
      }
      const idOf=a=>String(a?.ad_archive_id ?? a?.adArchiveID ?? a?.adArchiveId ?? "");
      const active=group.filter(a=>(a?.is_active ?? a?.isActive)!==false && /^\d{5,}$/.test(idOf(a)));
      if(!active.length) continue;
      const a=active[0], snap=a.snapshot || a.adSnapshot || {};
      const memberIds=[...new Set(active.map(idOf))];
      const reported=Number(node.collation_count ?? node.collationCount ?? a.collation_count ?? a.collationCount);
      const activeAds = active.length===group.length && Number.isSafeInteger(reported) && reported>memberIds.length ? reported : memberIds.length;
      const advertiser=String(a.page_name || a.pageName || snap.page_name || "").trim().slice(0,200);
      if(!advertiser)continue;
      const creatives=[snap,...[snap.cards,snap.images,snap.videos].filter(Array.isArray).flat()].filter(Boolean);
      const url=keys=>creatives.flatMap(x=>keys.map(k=>x[k])).find(s=>typeof s==="string" && s.startsWith("https://") && s.length<=2200);
      const image=url(["original_image_url","resized_image_url","video_preview_image_url"]);
      const video=url(["video_hd_url","video_sd_url"]);
      const landing=url(["link_url"]);
      const date=new Date(Number(a.startDate||a.start_date)*1000);
      const copy=snap.body?.text || snap.body?.markup?.__html || snap.caption || snap.title || "";
      result.push({libraryId:memberIds[0],memberIds,activeAds,advertiser,
        advertiserId:String(a.page_id || a.pageID || snap.page_id || ""),
        copyPreview:String(copy).replace(/<[^>]+>/g," ").slice(0,2100),
        startedAt:Number.isFinite(date.getTime())?date.toLocaleDateString("pt-BR",{timeZone:"UTC"}):null,
        cta:typeof snap.cta_text==="string"?snap.cta_text.slice(0,120):null,
        creativeType:video?"vídeo":image?"imagem":"não identificado",
        videos:video?[video]:[],images:image?[image]:[],landingPages:landing?[landing]:[]});
    }
  }
  return result;
}

export function collectAds() {
  const cards=new Map(),owner=new Map();
  function add(ad){
    if(!ad.libraryId)return;
    const members=ad.memberIds||[ad.libraryId];
    const prior=new Set(members.map(id=>owner.get(id)).filter(Boolean));
    const key=prior.values().next().value||ad.libraryId;
    const old=cards.get(key);
    let largest=1;
    if(prior.size>1){
      for(const other of prior)largest=Math.max(largest,cards.get(other)?.activeAds||1);
      for(const [id,parent] of owner)if(prior.has(parent))owner.set(id,key);
      for(const other of prior)if(other!==key)cards.delete(other);
    }
    for(const id of members){
      owner.set(id,key);
    }
    const {memberIds,...fields}=ad;
    const next={...fields,libraryId:key,activeAds:Math.max(largest,old?.activeAds||1,ad.activeAds||1)};
    if(old){
      for(const field of ["advertiserId","advertiser","copyPreview","images","videos","landingPages","startedAt","cta"]){
        if(!next[field]?.length)next[field]=old[field];
      }
      if(next.videos?.length)next.creativeType="vídeo";
      else if(next.images?.length)next.creativeType="imagem";
    }
    cards.set(key,next);
  }
  return {cards,add};
}

// Scroll the real results container. A long first page can require many
// movements before more cards load. Only call it stalled near the bottom.
function advance(retry){
  const root=document.scrollingElement || document.documentElement;
  const nested=Array.from(document.querySelectorAll("div")).filter(el=>el.clientHeight>250 &&
    el.scrollHeight>el.clientHeight+30 && /auto|scroll/.test(getComputedStyle(el).overflowY) &&
    /Identificação da biblioteca|Library ID|ID de la biblioteca|Identificador de la biblioteca/i.test(el.innerText));
  const scroller=nested.sort((a,b)=>b.scrollHeight-a.scrollHeight)[0] || root;
  const step=Math.max(700,scroller.clientHeight*1.15);
  const remaining=scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight;
  // Meta sometimes replaces infinite scrolling with a separate pagination
  // button between the last card and the footer. Never expand ad copy or CTAs.
  if(remaining<50 && retry){
    const controls=Array.from(document.querySelectorAll('button,[role="button"]'));
    const more=controls.reverse().find(el=>{
      if(!/^(?:ver mais|ver más|mostrar más|carregar mais|load more|see more|show more)(?: (?:resultados|results|anúncios|anuncios|ads))?$/i.test(el.innerText?.trim()))return false;
      if(el.closest('a[href]') || el.disabled || el.getAttribute('aria-disabled')==='true')return false;
      const rect=el.getBoundingClientRect();
      if(!rect.width || !rect.height || rect.bottom<0 || rect.top>innerHeight)return false;
      const tail=document.body.innerText.slice(document.body.innerText.lastIndexOf(el.innerText.trim())+el.innerText.trim().length).trim();
      if(!/^(?:Status do sistema|Estado del sistema|System status|API da Biblioteca|API de la biblioteca|Ad Library API)/i.test(tail))return false;
      for(let p=el.parentElement;p && p!==document.body;p=p.parentElement){
        if(/Identificação da biblioteca|Library ID|ID de la biblioteca|Identificador de la biblioteca/i.test(p.innerText)){
          return /Status do sistema|Estado del sistema|System status/i.test(p.innerText) ||
            p.querySelectorAll('[role="button"],button').length>10;
        }
      }
      return true;
    });
    if(more){more.click();return {height:scroller.scrollHeight,atBottom:true,position:scroller.scrollTop}}
  }
  if(retry && remaining<50)scroller.scrollBy(0,-step*0.75);
  else scroller.scrollBy(0,step);
  return {height:scroller.scrollHeight,atBottom:remaining<50,position:scroller.scrollTop};
}

// The NAS owns the search. A stalled view advances to another slice of the
// same public query. Neither elapsed time nor a card count ends a search.
export function* views(url) {
  const base=new URL(url);
  const original=base.searchParams.get("country");
  const markets=original==="ALL"
    ? "US IN BR MX ES GB CA AU DE FR PH ID IT AR CO CL PE ZA NG PK NL PL TR JP KR TH MY SG NZ IE PT AE SA EG SE CH BE AT RO GR CZ BD VN".split(" ") : [];
  for(const media of ["all","video","image"]){
    for(const country of [original,...markets]){
      const query=new URL(base);
      query.searchParams.set("country",country);
      query.searchParams.set("media_type",media);
      yield {url:query.href,country,media};
    }
  }
}
export function leader(cards){
  const counts=new Map();
  for(const ad of cards.values()){
    const key=ad.advertiserId ? "id:"+ad.advertiserId : "name:"+ad.advertiser;
    if(!ad.advertiser)continue;
    counts.set(key,(counts.get(key)||0)+ad.activeAds);
  }
  return Math.max(0,...counts.values());
}

export async function browseAds(page,url,minimum,{signal,onProgress=async()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  const {cards,add}=collectAds();
  const extraCountries=new Set();
  let total=null,scrolls=0,viaJson=false,closed=false;
  const listen=async res=>{
    if(!/^https:\/\/(?:www\.)?facebook\.com\/(?:api\/graphql\/|ads\/library\/async)/.test(res.url()))return;
    try{
      const body=await res.text();
      if(closed||body.length>7000000||!/collated_results|collatedResults/.test(body))return;
      for(const ad of readGroups(body)){add(ad);viaJson=true}
    }catch{ /* The public DOM remains available. */ }
  };
  const output=stop=>({
    cards:[...cards.values()],total,
    scan:{minimum,scrolls,stop,extraCountries:[...extraCountries],executor:"NAS"},
    method:viaJson?"json+dom":"dom"
  });
  page.on("response",listen);
  try{
    for(const view of views(url)){
      signal?.throwIfAborted();
      // Only the navigation has a timeout. Slow or unavailable individual
      // views never terminate a job that has other results to inspect.
      try{await page.goto(view.url,{waitUntil:"domcontentloaded",timeout:30000})}
      catch(err){if(!cards.size)throw err;continue}
      if(view.country!==new URL(url).searchParams.get("country"))extraCountries.add(view.country);
      let idle=0,empty=0,lastTop=-1,previous=cards.size,retries=0;
      for(;;){
        signal?.throwIfAborted();
        await sleep(previous===0?950:480);
        let batch;
        try{batch=await page.evaluate(visibleCards)}
        catch(err){if(err.message.includes("Execution context was destroyed"))continue;throw err}
        if(view.media==="all"&&!extraCountries.size)total=batch.total??total;
        for(const ad of batch.cards)add(ad);
        const best=leader(cards);
        await onProgress({scrolls,unique:cards.size,best,country:view.country,media:view.media});
        if(best>=minimum)return output("target");
        if(!batch.cards.length){
          if(batch.empty||batch.total===0||++empty>=18)break;
          continue;
        }
        empty=0;
        const pos=await page.evaluate(advance,idle%5===1);
        scrolls++;
        if(cards.size>previous){idle=0;retries=0}
        else if(pos.atBottom||pos.position===lastTop)idle++;
        else if(++retries>45)break;
        lastTop=pos.position;
        previous=cards.size;
        // After two attempts to load more at the footer, move to the next
        // country or format. Do not mistake repeated cards for new ads.
        if(idle>=10)break;
      }
      if(!cards.size){
        if(total===0)return output("end");
        throw Error("META_NO_READABLE_CARDS");
      }
    }
    return output(leader(cards)>=minimum?"target":"stalled");
  }finally{closed=true;page.off("response",listen)}
}
