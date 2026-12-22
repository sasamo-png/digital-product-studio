import { test } from "node:test";
import assert from "node:assert/strict";
import { views, browseAds, collectAds, readGroups } from "../lib/radar-scroll.mjs";
const url="https://www.facebook.com/ads/library/?active_status=active&country=ALL&q=quiz.app";
test("the NAS continues beyond 360 cards until a single advertiser reaches 50", async()=>{
  let index=0,closed=false;
  const page={goto(){},on(){},off(){closed=true},evaluate(fn){
    if(fn.name==="advance")return {atBottom:false,position:++index};
    const card={advertiser:index>=370?"Marca":"Otro "+index,activeAds:index>=370?25:1,libraryId:String(12345+index)};
    return {cards:[card,card],total:50000};
  }};
  const r=await browseAds(page,url,50,{sleep:async()=>{}});
  assert.equal(r.scan.stop,"target");
  assert.equal(r.cards.length,372);
  assert.equal(r.scan.scrolls,371);
  assert.equal(closed,true);
});
test("country and keyword stay fixed when changing media types",()=>{
  const variants=Array.from(views(url.replace("ALL","ES")));
  assert.deepEqual(variants.map(v=>v.media),["all","video","image"]);
  assert.ok(variants.every(v=>v.country==="ES" && new URL(v.url).searchParams.get("q")==="quiz.app"));
});
test("cancellation closes the response listener",async()=>{
  const ctl=new AbortController();
  let closed=false;
  const page={goto(){},on(){},off(){closed=true},evaluate(fn){
    if(fn.name==="advance")return {atBottom:false,position:1};
    return {cards:[{libraryId:"10000",advertiser:"Una",activeAds:1}]};
  }};
  await assert.rejects(browseAds(page,url,50,{signal:ctl.signal,sleep:async()=>{},onProgress(){ctl.abort()}}),{name:"AbortError"});
  assert.equal(closed,true);
});
test("grouped ads are deduplicated across countries",()=>{
  const {cards,add}=collectAds();
  const [ad]=readGroups(JSON.stringify({collatedResults:[{adArchiveID:"12345",pageName:"X",isActive:true},{adArchiveID:"12346",pageName:"X",isActive:true}],collationCount:45}));
  add(ad);add({...ad,libraryId:"12346"});add({libraryId:"12346",advertiser:"X",activeAds:1});
  assert.equal(cards.size,1);
  assert.equal([...cards.values()][0].activeAds,45);
});
