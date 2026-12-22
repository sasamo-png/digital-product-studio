import { NextResponse } from "next/server";
import { z } from "zod";

import { readJsonBody, jsonBodyErrorResponse } from "@/lib/http";
import { buildAdsLibraryUrl, serializeRadar, type RadarJob, type RawRadar } from "@/lib/radar";
import { paired } from "@/lib/sync-nas";
import { enqueue, exchangeRadar, currentJob, cancelJob, workerPacket } from "@/lib/radar-jobs";
import { cloudEnabled, validPeer } from "@/lib/peer";
import { classifyRadarNiche } from "@/lib/ai/radar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Microservicio del robot (contenedor Docker aislado). Configurable por entorno.
const RADAR_URL = process.env.RADAR_URL?.trim().replace(/\/+$/, "");
const RADAR_SECRET = process.env.RADAR_SECRET; // opcional, si el robot añade auth

const inputSchema = z.object({
  keyword: z
    .string()
    .trim()
    .min(1, "Escribe una palabra clave o anunciante.")
    .max(120),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^(ALL|[A-Z]{2})$/)
    .default("ALL"),
  minAds: z.number().int().min(1).max(1000000).default(50),
  enrich: z.boolean().optional().default(true),
});

type Input=z.infer<typeof inputSchema>;
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"cache-control":"private, no-store"}});

async function relay(body:unknown) {
  const connection=paired();
  if(!connection)throw Error("RADAR_OFFLINE");
  const response=await fetch(connection.origin+"/api/radar",{
    method:"POST",cache:"no-store",redirect:"error",
    headers:{authorization:"Bearer "+connection.secret,"content-type":"application/json"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(24000)
  });
  return json(await response.json(),response.status);
}

function failure(err:unknown){
  if(err instanceof Error){
    if(err.message==="RADAR_BUSY")return json({error:"Ya hay una búsqueda en el NAS. Detenla antes de iniciar otra."},409);
    if(err.message==="RADAR_CONFLICT")return json({error:"La búsqueda cambió. Actualiza el estado e inténtalo de nuevo."},409);
    if(err.message==="RADAR_INCOMPLETE")return json({error:"No se ha confirmado el mínimo."},422);
  }
  return json({error:"No se pudo consultar la cola del Radar. Vuelve a intentarlo."},503);
}
export async function GET(){
  try {
    if(cloudEnabled())return json({job:await currentJob()});
    if(paired())return await relay({op:"state"});
    return json({job:null});
  }catch(err){return failure(err)}
}

// Keep the user's optional key on the originating server. Never save it with the job.
async function addNiche(result:ReturnType<typeof serializeRadar>,country:string,request:Request){
  const apiKey=request.headers.get("x-openai-key")?.trim();
  if(apiKey && result.ads.length){
    const samples=result.ads.map(a=>a.copy).filter(c=>c.length>20).slice(0,8);
    if(samples.length)try{
      const ai=await classifyRadarNiche({country,pageName:result.pageName,samples},apiKey);
      result.niche=ai.niche;result.angle=ai.angle;result.nicheSource="ia";
    }catch{ /* Keep the local classification. */ }
  }
  return result;
}
async function standalone(input:Input,request:Request){
  const {keyword,country,minAds,enrich}=input;
  const response=await fetch((RADAR_URL||"http://127.0.0.1:3010")+"/analyze",{
    method:"POST",redirect:"error",cache:"no-store",signal:request.signal,
    headers:{"Content-Type":"application/json",...(RADAR_SECRET?{"x-radar-key":RADAR_SECRET}:{})},
    body:JSON.stringify({url:buildAdsLibraryUrl(keyword,country),minAds})
  });
  if(!response.ok)throw Error("RADAR_UNAVAILABLE");
  const raw: RawRadar=await response.json();
  if(!raw.ok||!Array.isArray(raw.ads))throw Error("RADAR_INVALID_RESPONSE");
  const result=serializeRadar(raw);
  return json(enrich?await addNiche(result,country,request):result);
}
export async function POST(request:Request){
  const peer=validPeer(request);
  let body:unknown;
  try{body=await readJsonBody(request,peer?4100000:65536)}
  catch(e){return jsonBodyErrorResponse(e)??json({error:"JSON inválido."},400)}
  try{
    const op=z.object({op:z.string()}).safeParse(body);
    if(op.success){
      if(op.data.op==="state"&&peer)return json({job:await currentJob()});
      const control=z.object({op:z.enum(["cancel","niche"]),id:z.string().uuid()}).safeParse(body);
      if(control.success){
        const {id,op:action}=control.data;
        if(action==="cancel"){
          if(paired())return await relay(control.data);
          if(!cloudEnabled())return json({error:"No hay enlace."},503);
          return json({job:await cancelJob(id)});
        }
        const job:RadarJob|null=paired()?(await (await relay({op:"state"})).json()).job:await currentJob();
        if(job?.id!==id||!job.result)return json({error:"Sin resultado."},409);
        return json(await addNiche(job.result,job.country,request));
      }
      if(!peer)return json({error:"Operación reservada al NAS."},403);
      const packet=workerPacket.safeParse(body);
      if(!packet.success)return json({error:"Mensaje inválido."},400);
      return json(await exchangeRadar(packet.data));
    }
    const input=inputSchema.safeParse(body);
    if(!input.success)return json({error:"Datos de entrada inválidos."},400);
    const {keyword,country,minAds}=input.data;
    if(cloudEnabled())return json({job:await enqueue({keyword,country,minAds})},202);
    if(paired())return await relay({keyword,country,minAds});
    if(process.env.VERCEL&&!RADAR_URL)throw Error("RADAR_OFFLINE");
    return await standalone(input.data,request);
  }catch(e){return failure(e)}
}
