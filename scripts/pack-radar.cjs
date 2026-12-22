// Resolve only the production dependency tree pinned by package-lock.json.
const fs=require("node:fs"),path=require("node:path");
const visited=new Set();
function copy(name,from){
  const roots=require("node:module").createRequire(path.join(from,"package.json")).resolve.paths(name);
  const dir=roots.map(p=>path.join(p,name)).find(p=>fs.existsSync(path.join(p,"package.json")));
  if(!dir||!dir.startsWith("/app/node_modules/"))throw Error("Missing "+name);
  if(visited.has(dir))return;
  visited.add(dir);
  fs.cpSync(dir,path.join("/bundle/radar",path.relative("/app",dir)),{recursive:true});
  const pkg=require(path.join(dir,"package.json"));
  for(const dep of Object.keys(pkg.dependencies||{}))copy(dep,dir);
}
copy("puppeteer-core","/app");
