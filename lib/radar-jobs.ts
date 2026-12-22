import "server-only";
import { randomUUID } from "node:crypto";
import { getCache } from "@vercel/functions";
import { get, head, put, BlobNotFoundError, BlobPreconditionFailedError } from "@vercel/blob";
import { z } from "zod";
import { isSearching, serializeRadar, type RadarJob } from "./radar";
import { summarize } from "./radar-browser";

const path = "private/radar-nas-v1.json";
const cache = () => getCache({namespace:"radar-" + process.env.VERCEL_PROJECT_ID});
type Stored = RadarJob & {lease?:string};
const count=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const region=z.string().regex(/^(ALL|[A-Z]{2})$/);
const id=z.string().uuid();
const lease=z.object({id,lease:id});
const version=z.string().regex(/^[a-f0-9]{64}$/);
const progress=z.object({unique:count,scrolls:count,best:count,country:region,media:z.enum(["all","video","image"])});
const text=z.string().max(3000).nullish();
const urls=z.array(z.string().max(3000)).max(2).optional();
const card=z.object({
  libraryId:z.string().regex(/^\d{5,50}$/),activeAds:count.positive(),
  advertiser:z.string().max(200),advertiserId:text,startedAt:text,
  copyPreview:text,cta:text,creativeType:text,images:urls,videos:urls,landingPages:urls
});
export const workerPacket=z.discriminatedUnion("op",[
  z.object({op:z.literal("claim"),version,lease:id}),
  lease.extend({op:z.literal("progress"),progress,waiting:z.boolean()}),
  lease.extend({op:z.literal("fault"),reason:z.enum(["browser","meta","size","connection"])}),
  lease.extend({op:z.literal("done"),cards:z.array(card),total:count.nullable(),progress,
    extraCountries:z.array(region).max(250)})
]);

// A single private studio can run one browser at a time. Conditional writes
// prevent late reports, double clicks or a stale lease from replacing a job.
async function read(write=false){
  const tag=write?await head(path).then(r=>r.etag).catch(e=>{
    if(e instanceof BlobNotFoundError)return undefined;
    throw e;
  }):undefined;
  const res=await get(path,{access:"private",useCache:false,headers:{"accept-encoding":"identity"}});
  if(!res)return {job:null,tag:undefined};
  if(res.statusCode!==200 || (write&&!tag))throw Error("RADAR_CONFLICT");
  return {job:await new Response(res.stream).json() as Stored,tag};
}
async function save(job:Stored,tag?:string){
  job.updated=Date.now();
  try{
    await put(path,JSON.stringify(job),{access:"private",allowOverwrite:!!tag,
      ifMatch:tag,addRandomSuffix:false,contentType:"application/octet-stream"});
  }catch(e){
    if(e instanceof BlobPreconditionFailedError)throw Error("RADAR_CONFLICT");
    throw e;
  }
  try{await cache().set("idle",!isSearching(job.status),{ttl:60})}catch{}
}
function visible(job:Stored|null){
  if(!job)return null;
  const copy={...job};
  delete copy.lease;
  return copy;
}
export async function currentJob(){return visible((await read()).job)}
export async function enqueue(input:Pick<RadarJob,"keyword"|"country"|"minAds">){
  const {job,tag}=await read(true);
  if(job&&isSearching(job.status)){
    if(job.keyword===input.keyword&&job.country===input.country&&job.minAds===input.minAds)return visible(job);
    throw Error("RADAR_BUSY");
  }
  const next:Stored={id:randomUUID(),...input,status:"queued",created:Date.now(),updated:Date.now()};
  await save(next,tag);
  return visible(next);
}
export async function cancelJob(jobId:string){
  const {job,tag}=await read(true);
  if(!job||job.id!==jobId)throw Error("RADAR_CONFLICT");
  if(isSearching(job.status)){
    job.status="cancelled";delete job.lease;
    await save(job,tag);
  }
  return visible(job);
}
export async function exchangeRadar(msg:z.infer<typeof workerPacket>){
  if(msg.op==="claim"){
    try{if(await cache().get("idle")===true)return {job:null}}catch{}
  }
  const {job,tag}=await read(true);
  if(!job||!isSearching(job.status)){
    if(msg.op==="claim"){
      try{await cache().set("idle",true,{ttl:60})}catch{}
      return {job:null};
    }
    return {stop:true};
  }
  if(msg.op==="claim"){
    if(job.lease && job.lease!==msg.lease && Date.now()-job.updated<90000)return {job:null};
    job.lease=msg.lease;job.version=msg.version;job.status="running";
    await save(job,tag);
    return {job:visible(job)};
  }
  if(job.id!==msg.id||job.lease!==msg.lease)return {stop:true};
  if(msg.op==="progress"){
    job.progress=msg.progress;
    job.status=msg.waiting?"waiting":"running";
  }else if(msg.op==="fault"){
    job.status="error";
    job.error={
      browser:"El NAS no ha podido iniciar el navegador.",
      meta:"Meta no devolvió anuncios legibles al NAS. Vuelve a intentarlo más tarde.",
      size:"El resultado es demasiado grande para transferirlo.",
      connection:"Se interrumpió la conexión con el NAS."
    }[msg.reason];
  }else{
    const raw=summarize(msg.cards,msg.total);
    const result=serializeRadar({...raw,scan:{executor:"NAS",minimum:job.minAds,
      scrolls:msg.progress.scrolls,extraCountries:msg.extraCountries,stop:"target",reviewed:msg.progress.unique}});
    const sums=new Map<string,number>();
    for(const a of result.ads)if(a.advertiser)sums.set(a.advertiser,(sums.get(a.advertiser)||0)+a.activeAds);
    if(!Array.from(sums.values()).some(n=>n>=job.minAds))throw Error("RADAR_INCOMPLETE");
    job.status="done";job.result=result;job.progress=msg.progress;
  }
  if(!isSearching(job.status))delete job.lease;
  await save(job,tag);
  return {stop:!isSearching(job.status)};
}
