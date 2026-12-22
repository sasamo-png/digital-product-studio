import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import puppeteer from "puppeteer-core";
import { browseAds } from "./radar-scroll.mjs";

const dir=fileURLToPath(new URL(".",import.meta.url));
export async function launch(){
  const fonts=dir+"fonts.conf";
  writeFileSync(fonts,'<fontconfig><dir>'+dir+'fonts</dir><cachedir>/tmp/studio-fonts</cachedir></fontconfig>');
  const browser=await puppeteer.launch({
    executablePath:dir+"chromium/chromium",
    pipe:true,headless:true,timeout:35000,protocolTimeout:35000,
    env:{HOME:"/tmp",PATH:process.env.PATH,LD_LIBRARY_PATH:dir+"lib",FONTCONFIG_FILE:fonts,LANG:"en_US.UTF-8"},
    args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-background-networking","--lang=pt-BR","--disable-crash-reporter","--disable-sync","--renderer-process-limit=2"],
    defaultViewport:{width:1365,height:1050}
  });
  try{
    const page=(await browser.pages())[0]||await browser.newPage();
    await page.setExtraHTTPHeaders({"Accept-Language":"pt-BR,pt;q=0.9,en;q=0.8"});
    await page.setRequestInterception(true);
    page.on("request",r=>{
      const allowed=/^https:\/\/(?:[\w-]+\.)*(?:facebook\.com|fbcdn\.net|facebook\.net)\//i.test(r.url());
      void (allowed&&!["media","font"].includes(r.resourceType())?r.continue():r.abort()).catch(()=>{});
    });
    return {browser,page};
  }catch(e){await browser.close();throw e}
}

export function library(job){
  const params=new URLSearchParams({active_status:"active",ad_type:"all",country:job.country,q:job.keyword,search_type:"keyword_unordered",media_type:"all"});
  return "https://www.facebook.com/ads/library/?"+params;
}
async function send(msg){
  const {origin,secret}=JSON.parse(readFileSync("/keys/cloud-sync","utf8"));
  if(!/^https:\/\/[a-z0-9.-]+\.vercel\.app$/.test(origin)||!/^[a-f0-9]{64}$/.test(secret))throw Error("config");
  const r=await fetch(origin+"/api/radar",{method:"POST",redirect:"error",cache:"no-store",
    headers:{authorization:"Bearer "+secret,"content-type":"application/json"},
    body:JSON.stringify(msg),signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(String(r.status));
  return r.json();
}

// Keep the full count even when the response needs to omit heavy media.
function compact(cards){
  if(Buffer.byteLength(JSON.stringify(cards))<3100000)return cards;
  return cards.map(({advertiser,advertiserId,activeAds,libraryId,startedAt,copyPreview})=>
    ({advertiser,advertiserId,activeAds,libraryId,startedAt,copyPreview:copyPreview?.slice(0,180)}));
}

async function run(job,lease){
  const ticket={id:job.id,lease};
  const ctl=new AbortController();
  let progress={scrolls:0,unique:0,best:0,country:job.country,media:"all"};
  let browser,waiting=false,reporting=false,last=Date.now();
  const ping=async()=>{
    if(reporting||ctl.signal.aborted)return;
    reporting=true;
    try{
      const reply=await send({...ticket,op:"progress",progress,waiting});
      if(reply.stop)ctl.abort();
      last=Date.now();
    }catch{
      // If another instance may have acquired the lease, give it the browser.
      if(Date.now()-last>70000)ctl.abort();
    }finally{reporting=false}
  };
  const timer=setInterval(ping,13000);
  let reason="browser";
  try{
    let pause=60000;
    while(!ctl.signal.aborted){
      waiting=false;
      reason="browser";
      const session=await launch();
      browser=session.browser;
      reason="meta";
      const result=await browseAds(session.page,library(job),job.minAds,{
        signal:ctl.signal,onProgress:p=>{progress=p}
      });
      await browser.close();browser=undefined;
      if(result.scan.stop==="target"){
        const cards=compact(result.cards);
        reason="size";
        if(Buffer.byteLength(JSON.stringify(cards))>3500000)throw Error("size");
        reason="connection";
        const packet={op:"done",...ticket,cards,total:result.total,extraCountries:result.scan.extraCountries,progress};
        clearInterval(timer);
        while(reporting)await delay(100);
        for(let attempt=0;!ctl.signal.aborted;attempt++){
          try{await send(packet);return}
          catch(e){
            if(attempt>=3||["400","413","422"].includes(e.message))throw e;
            await delay(2500);
          }
        }
        return;
      }
      // No hit in the accessible library. Free Chromium, keep the job alive,
      // then refresh from scratch so expired ads never accumulate across passes.
      waiting=true;await ping();
      await delay(pause,undefined,{signal:ctl.signal});
      pause=Math.min(pause*2,900000);
    }
  }catch{
    clearInterval(timer);
    if(!ctl.signal.aborted){
      while(reporting)await delay(100);
      await send({op:"fault",...ticket,reason}).catch(()=>{});
    }
  }finally{
    clearInterval(timer);
    await browser?.close().catch(()=>{});
  }
}
export async function startRadar(){
  for(;;){
    try{
      const lease=randomUUID();
      const {job}=await send({op:"claim",version:process.env.STUDIO_VERSION,lease});
      if(job)await run(job,lease);
    }catch{ /* Offline. Pending jobs stay in the private queue. */ }
    await delay(18000);
  }
}
