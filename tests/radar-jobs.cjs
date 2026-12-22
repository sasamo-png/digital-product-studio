// Run with node --test tests/radar-jobs.cjs. In-memory substitutes for the
// private store and its cache. No network access or Vercel tokens needed.
const {test}=require("node:test"), assert=require("node:assert/strict");
const ts=require("typescript"),fs=require("node:fs"), {randomUUID}=require("node:crypto");
let value,etag=0;
const cache=new Map();
class Missing extends Error {}
class Conflict extends Error {}
const provided={
  "server-only":{},
  "@vercel/functions":{getCache:()=>({get:k=>cache.get(k),set:(k,v)=>cache.set(k,v)})},
  "@vercel/blob":{
    BlobNotFoundError:Missing,BlobPreconditionFailedError:Conflict,
    head:async()=>{if(!value)throw new Missing();return {etag:String(etag)}},
    get:async()=>value?{statusCode:200,stream:new Response(value).body}:null,
    put:async(_,data,opts)=>{
      assert.equal(opts.access,"private");
      if(value&&String(etag)!==opts.ifMatch)throw new Conflict();
      value=data;etag++;
    }
  }
};
for(const name of ["radar","radar-browser","radar-jobs"]){
  const code=ts.transpileModule(fs.readFileSync("lib/"+name+".ts","utf8"),
    {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const out={};
  new Function("require","exports",code)(n=>provided[n]||require(n),out);
  provided["./"+name]=out;
}
const {enqueue,exchangeRadar,currentJob,cancelJob,workerPacket}=provided["./radar-jobs"];
const send=msg=>exchangeRadar(workerPacket.parse(msg));
test("only the current NAS job can report and only confirmed counts finish a search",async()=>{
 const input={keyword:"quiz.app",country:"ALL",minAds:50};
 const first=await enqueue(input);
 assert.equal((await enqueue(input)).id,first.id);
 await assert.rejects(enqueue({...input,keyword:"other"}),/BUSY/);
 const claim={op:"claim",lease:randomUUID(),version:"a".repeat(64)};
 assert.equal((await send(claim)).job.id,first.id);
 assert.equal((await send({...claim,lease:randomUUID()})).job,null);
 assert.equal((await currentJob()).lease,undefined);
 const progress={unique:2,best:50,country:"ES",media:"all",scrolls:401};
 const report={op:"progress",id:first.id,lease:claim.lease,progress,waiting:false};
 await send(report);
 await cancelJob(first.id);
 const second=await enqueue(input);
 assert.equal((await send(report)).stop,true);
 assert.equal((await send(claim)).job.id,second.id);
 const cards=[1,2].map(i=>({libraryId:"1000"+i,advertiser:"Marca",activeAds:25}));
 const done={...report,op:"done",id:second.id,cards,extraCountries:["ES"],total:43000};
 await assert.rejects(send({...done,cards:[cards[0],cards[0]]}),/INCOMPLETE/);
 await send(done);
 const job=await currentJob();
 assert.equal(job.status,"done");
 assert.equal(job.result.scan.executor,"NAS");
 assert.equal(job.result.ads.length,2);
 assert.equal((await send(done)).stop,true);
});
