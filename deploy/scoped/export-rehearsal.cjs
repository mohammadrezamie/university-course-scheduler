"use strict";

const http = require("node:http");
const { readFile } = require("node:fs/promises");
const fs = require("node:fs");
const { realpathSync } = fs;
const { createHash } = require("node:crypto");
const path = require("node:path");

async function loadPublicAssets(root) {
  const app = "research/laravel-rust-storage/";
  const brand = "assets/branding/";
  const types = {
    js: "text/javascript; charset=utf-8",
    css: "text/css; charset=utf-8",
    svg: "image/svg+xml",
    webp: "image/webp",
    woff2: "font/woff2",
  };
  const assets = new Map();
  const files = [
    ...["client.js", "ui.js", "style.css"].map(name => ["/rehearsal/" + name, app + "browser/" + name]),
    ...["typed-views.js", "typed-views.css"].map(name => ["/rehearsal/" + name, app + "typed-ui/dist/" + name]),
    ...["vahedchi-icon.svg", "aidarc.webp", "azad-university.webp", "science-research-branch.webp",
      "takin.webp", "takinpro.webp", "takintech.webp"].map(name => ["/" + brand + name, brand + name]),
    ["/assets/fonts/estedad/Estedad-variable.woff2", "assets/fonts/estedad/Estedad-variable.woff2"],
  ];
  for (const [url, file] of files) {
    assets.set(url, { bytes: await readFile(path.join(root, file)), type: types[file.split(".").pop()] });
  }
  const index = await readFile(path.join(root, app, "browser/index.html"), "utf8");
  const {renderScopedPage}=require(path.join(root,"src/scoped-export-http.cjs"));
  for(const route of ["/","/login"]){assets.set(route,{bytes:Buffer.from(renderScopedPage(index,route,true)),type:"text/html; charset=utf-8"});}
  return assets;
}

// The same HTTP handler is used by the operator service and denial-only fixture.
async function createRehearsalServer({ candidateDir, backendPort, browser }) {
  if (!path.isAbsolute(candidateDir) || !Number.isInteger(backendPort) || backendPort < 1024 || backendPort > 65535 || !browser) throw Error("Invalid rehearsal settings");
  const { createScopedExportHandler } = require(path.join(candidateDir, "src/scoped-export-http.cjs"));
  return createAssetServer(candidateDir, createScopedExportHandler({
    backendPort, browser, syntheticOnly: true, origin: "https://vahedchi.ir",
  }));
}
async function createAssetServer(candidateDir, handle, custody) {
  const assets = await loadPublicAssets(candidateDir);
  const server = http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    try {
      if (req.headers.host !== "vahedchi.ir") {
        res.writeHead(403, { "cache-control": "no-store" }).end();
        return;
      }
      if (custody && !custody()) {
        res.writeHead(503, {"cache-control":"no-store"}).end();
        return;
      }
      const asset = req.method === "GET" ? assets.get(req.url) : undefined;
      if (asset) {
        res.writeHead(200, {
          "cache-control": "no-store", "content-type": asset.type,
          "content-length": asset.bytes.length, "x-content-type-options": "nosniff",
        }).end(asset.bytes);
        return;
      }
      if (await handle(req, res)) return;
      res.writeHead(404, { "cache-control": "no-store" }).end();
    } catch {
      res.destroy();
    }
  });
  server.maxConnections = 16;
  server.setTimeout(70000, socket => socket.destroy());
  return server;
}

// Bind the entrypoint, assets and renderer modules to the same resolved
// release roots. These checks complement the separate trusted byte verifier;
// they do not establish provenance or prevent a privileged operator mutation.
function resolveRuntimePaths({ candidateDir, entrypoint, execPath, browsersPath }, realpath = realpathSync) {
  const values = [candidateDir, entrypoint, execPath, browsersPath];
  if (!values.every(value => typeof value === "string" && path.isAbsolute(value))) {
    throw Error("Absolute runtime paths required");
  }
  const candidate = realpath(candidateDir);
  const entry = realpath(entrypoint);
  const executable = realpath(execPath);
  const renderer = path.dirname(path.dirname(path.dirname(executable)));
  const packageDir = path.join(renderer, "node_modules", "playwright");
  const browsers = path.join(renderer, "browsers");
  if (entry !== path.join(candidate, "deploy/scoped/export-rehearsal.cjs") ||
      executable !== path.join(renderer, "node/bin/node") ||
      realpath(packageDir) !== packageDir || realpath(browsersPath) !== browsers ||
      realpath(browsers) !== browsers || realpath(path.join(packageDir, "package.json")) !== path.join(packageDir, "package.json")) {
    throw Error("Runtime paths do not match verified release layout");
  }
  return { candidateDir: candidate, packageDir, browsersPath: browsers };
}

// Independent root-owned custody. A live renderer never obtains the offline
// backup key or the database. The existing synthetic entrypoint stays distinct.
const CONTROL="/etc/vahedchi-live";
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const hex=(value,n=64)=>typeof value==="string"&&value.length===n&&/^[0-9a-f]+$/.test(value)&&!/^0+$/.test(value);
const insist=ok=>{if(!ok)throw Error("Live renderer custody refused");};
const identity=m=>[m.dev,m.ino,m.uid,m.gid,m.mode,m.nlink,m.size,m.mtimeNs,m.ctimeNs].join(":");
function safeAncestors(file){
  insist(path.isAbsolute(file)&&realpathSync(file)===file);
  for(let p=path.dirname(file);;p=path.dirname(p)){
    const m=fs.lstatSync(p,{bigint:true});
    insist(m.isDirectory()&&m.uid===0n&&(m.mode&0o022n)===0n);
    if(p===path.dirname(p))break;
  }
}
function readProtected(file,limit){
  safeAncestors(file);
  const before=fs.lstatSync(file,{bigint:true});
  insist(before.isFile()&&before.uid===0n&&before.nlink===1n&&(before.mode&0o7777n)===0o640n&&before.size>0n&&before.size<=BigInt(limit));
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    insist(identity(fs.fstatSync(fd,{bigint:true}))===identity(before));
    const bytes=Buffer.alloc(Number(before.size));let offset=0;
    while(offset<bytes.length){const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);insist(n>0);offset+=n;}
    insist(identity(fs.fstatSync(fd,{bigint:true}))===identity(before)&&identity(fs.lstatSync(file,{bigint:true}))===identity(before));
    return {bytes,identity:identity(before)};
  }finally{fs.closeSync(fd);}
}
function canonical(raw,fields){
  const v=JSON.parse(raw.toString("utf8"));
  insist(v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k)));
  insist(raw.equals(Buffer.from(JSON.stringify(Object.fromEntries(fields.map(k=>[k,v[k]])))+"\n")));
  return v;
}
const scopeFields=["schema","mode","commit","archiveSha256","runtimeBinarySha256","runtimeManifestSha256","rendererArchiveSha256","rendererManifestSha256","proxyConfigSha256","serviceUnitSha256","tlsPolicySha256","hostProfileSha256","origin","storeId","storeSchemaSha256","backupPolicySha256","recoveryPlanSha256","realIntakeScopeSha256","academicPolicySha256","migrationPlanSha256","rollbackPlanSha256","officialPublication"];
const permitFields=["schema","scopeSha256","commit","storeId","runtimeBinarySha256","reviewEvidenceSha256","issuedAt","expiresAt","decision","officialPublication"];
const requestFields=["schema","scopeSha256","candidateDir","rendererDir","backendPort","port","reviewEvidenceSha256","decision","officialPublication"];
function validateRendererInputs(raw,now){
  const scope=canonical(raw.scope,scopeFields);
  const ids=scopeFields.filter(k=>!["schema","mode","officialPublication"].includes(k));
  const trusted=canonical(raw.trusted,[...ids,"scopeSha256"]);
  const permit=canonical(raw.permit,permitFields),request=canonical(raw.request,requestFields);
  const scopeHash=hash(raw.scope),reviewHash=hash(raw.evidence);
  insist(scope.schema==="vahedchi-activation-scope-v2"&&scope.mode==="live"&&scope.origin==="https://vahedchi.ir"&&scope.officialPublication===false);
  insist(hex(scope.commit,40)&&hex(scope.storeId,32)&&ids.filter(k=>k.endsWith("Sha256")).every(k=>hex(scope[k])));
  insist(trusted.scopeSha256===scopeHash&&ids.every(k=>trusted[k]===scope[k]));
  insist(scope.archiveSha256!==scope.rendererArchiveSha256&&scope.runtimeBinarySha256!==scope.archiveSha256&&scope.runtimeBinarySha256!==scope.rendererArchiveSha256);
  insist(permit.schema==="vahedchi-manual-activation-v1"&&permit.scopeSha256===scopeHash&&permit.commit===scope.commit&&permit.storeId===scope.storeId&&permit.runtimeBinarySha256===scope.runtimeBinarySha256&&permit.reviewEvidenceSha256===reviewHash&&permit.decision==="approved"&&permit.officialPublication===false);
  insist(Number.isSafeInteger(permit.issuedAt)&&Number.isSafeInteger(permit.expiresAt)&&permit.issuedAt>0&&permit.issuedAt<=now&&now<permit.expiresAt&&permit.expiresAt-permit.issuedAt<=86400);
  insist(request.schema==="vahedchi-live-renderer-request-v1"&&request.scopeSha256===scopeHash&&request.reviewEvidenceSha256===reviewHash&&request.decision==="approved"&&request.officialPublication===false&&request.backendPort===18765&&request.port===18766);
  insist(request.candidateDir === "/opt/vahedchi-live/releases/" + scope.commit);
  insist(request.rendererDir === "/opt/vahedchi-live/renderers/" + scope.rendererArchiveSha256);
  return {scope,request,issuedAt:permit.issuedAt,expiresAt:permit.expiresAt};
}

// Bound the remaining lifetime once, before the expensive inventory walk.
// A wall-clock correction must never extend or revive a pinned permit.
function pinRendererDeadline({issuedAt, expiresAt}, wall = Date.now, monotonic = process.hrtime.bigint) {
  const started = monotonic();
  let previous = wall();
  const expires = expiresAt * 1000;
  insist(Number.isSafeInteger(previous) && Number.isSafeInteger(expires) &&
    previous >= issuedAt * 1000 && previous < expires);
  const deadline = started + BigInt(expires - previous) * 1000000n;
  let invalid = false;
  return () => {
    if (invalid) return false;
    const now = wall(), elapsed = monotonic();
    invalid = !Number.isSafeInteger(now) || now < previous || now >= expires ||
      elapsed < started || elapsed >= deadline;
    previous = now;
    return !invalid;
  };
}

// The protected manifest digests are independently retained in the scope.
// Check every listed file and directory once before loading renderer modules,
// then pin identities and recheck metadata on each custody check. No arbitrary
// paths or unexpected tree entries. The inventories remain rehearsal evidence;
// this does not establish production authorization without the root permit.
function verifyTree(root,entries,{runtime=false}={}){
  insist(Array.isArray(entries)&&entries.length>0&&entries.length<=5000);
  const expected=new Map(),pins=new Map();let total=0;
  const rootMode=fs.lstatSync(root,{bigint:true});
  safeAncestors(root);
  insist(rootMode.isDirectory()&&rootMode.uid===0n&&(rootMode.mode&0o7777n)===0o550n);
  for(const e of entries){
    insist(e&&typeof e.path==="string"&&e.path.length<=1024&&e.path.split("/").every(p=>p&&p!=="."&&p!==".."&&!p.startsWith(".")&&/^[\x20-\x7e]+$/.test(p)&&!p.includes("\\"))&&!expected.has(e.path));
    const directory=!runtime&&e.type==="directory";
    insist(directory?e.mode===0o500:(runtime||e.type==="file")&&[0o400,0o500].includes(e.mode)&&Number.isSafeInteger(e.bytes)&&e.bytes>=0&&e.bytes<=512*1024*1024&&typeof e.sha256==="string"&&/^[a-f0-9]{64}$/.test(e.sha256));
    if(!directory){total+=e.bytes;insist(total<=768*1024*1024);}
    expected.set(e.path,{...e,directory});
    if(runtime)for(let p=path.posix.dirname(e.path);p!==".";p=path.posix.dirname(p)){
      if(!expected.has(p))expected.set(p,{directory:true,mode:0o500});
      else insist(expected.get(p).directory);
    }
  }
  if(runtime)expected.set("runtime-receipt.json",{receipt:true,mode:0o400});
  const seen=new Set();
  function walk(dir,relative){
    const before=fs.lstatSync(dir,{bigint:true});
    insist(before.isDirectory()&&before.uid===0n&&(before.mode&0o7777n)===0o550n);
    for(const name of fs.readdirSync(dir)){
      const rel=relative?relative+"/"+name:name,full=path.join(dir,name),e=expected.get(rel);
      insist(e&&!seen.has(rel));seen.add(rel);
      const m=fs.lstatSync(full,{bigint:true});
      insist(m.uid===0n&&m.gid===rootMode.gid&&(m.mode&0o7777n)===BigInt(e.mode|(e.mode>>3)));
      if(e.directory){insist(m.isDirectory());walk(full,rel);}
      else{
        insist(m.isFile()&&m.nlink===1n);
        if(!e.receipt){
          insist(m.size===BigInt(e.bytes));
          const fd=fs.openSync(full,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
          try{
            insist(identity(fs.fstatSync(fd,{bigint:true}))===identity(m));
            const h=createHash("sha256"),buf=Buffer.alloc(1024*1024);let count=0,n;
            while((n=fs.readSync(fd,buf,0,buf.length,null))>0){count+=n;insist(count<=e.bytes);h.update(buf.subarray(0,n));}
            insist(count===e.bytes&&h.digest("hex")===e.sha256&&identity(fs.fstatSync(fd,{bigint:true}))===identity(m));
          }finally{fs.closeSync(fd);}
        }
        insist(identity(fs.lstatSync(full,{bigint:true}))===identity(m));pins.set(full,identity(m));
      }
    }
    insist(identity(fs.lstatSync(dir,{bigint:true}))===identity(before));pins.set(dir,identity(before));
  }
  walk(root,"");insist(seen.size===expected.size);
  return ()=>{for(const [file,pin] of pins)insist(identity(fs.lstatSync(file,{bigint:true}))===pin);};
}
function createLiveCustody(){
  insist(process.getuid?.()>0);
  const specs={scope:["scope.json",16384],trusted:["trusted.json",16384],permit:["activation.json",4096],request:["renderer-request.json",16384],evidence:["review-evidence.json",1024*1024],renderer:["renderer-manifest.json",8*1024*1024]};
  const pinned=Object.fromEntries(Object.entries(specs).map(([k,[name,max]])=>[k,readProtected(path.join(CONTROL,name),max)]));
  const raw=Object.fromEntries(Object.entries(pinned).map(([k,v])=>[k,v.bytes]));
  const inputs=validateRendererInputs(raw,Math.floor(Date.now()/1000));
  const {scope,request}=inputs;
  const withinPermit=pinRendererDeadline(inputs);
  const receiptPath=path.join(request.candidateDir,"runtime-receipt.json");
  safeAncestors(receiptPath);
  const receiptStat=fs.lstatSync(receiptPath,{bigint:true});
  insist(receiptStat.isFile()&&receiptStat.uid===0n&&receiptStat.nlink===1n&&(receiptStat.mode&0o7777n)===0o440n&&receiptStat.size>0n&&receiptStat.size<=131072n);
  const receiptBytes=fs.readFileSync(receiptPath);
  insist(identity(fs.lstatSync(receiptPath,{bigint:true}))===identity(receiptStat)&&hash(receiptBytes)===scope.runtimeManifestSha256&&hash(raw.renderer)===scope.rendererManifestSha256);
  const receipt=JSON.parse(receiptBytes),renderer=JSON.parse(raw.renderer);
  insist(receipt.schema==="vahedchi-runtime-projection-v1"&&receipt.testedCommit===scope.commit&&receipt.sourceArchiveSha256===scope.archiveSha256&&receipt.syntheticOnly===true&&receipt.publicationAllowed===false&&Array.isArray(receipt.files)&&receipt.files.length===29);
  insist(renderer.schema==="vahedchi-renderer-inventory-v1"&&renderer.sourceCommit===scope.commit&&renderer.syntheticOnly===true&&renderer.publicationAllowed===false&&renderer.nodeVersionRequired==="26.15.0"&&renderer.playwrightVersionRequired==="1.66.0");
  insist(receipt.files.some(e=>e.path==="bin/vahedchi-laravel-storage-research"&&e.sha256===scope.runtimeBinarySha256));
  const runtimeCheck=verifyTree(request.candidateDir,receipt.files,{runtime:true}),rendererCheck=verifyTree(request.rendererDir,renderer.files);
  let revoked=false;
  const check=()=>{
    if(revoked)return false;
    try{
      insist(withinPermit());
      for(const [key,[name,max]] of Object.entries(specs)){
        const current=readProtected(path.join(CONTROL,name),max);
        insist(current.identity===pinned[key].identity&&current.bytes.equals(pinned[key].bytes));
      }
      insist(identity(fs.lstatSync(receiptPath,{bigint:true}))===identity(receiptStat));
      runtimeCheck();rendererCheck();insist(withinPermit());return true;
    }catch{revoked=true;return false;}
  };
  insist(check());return {request,check};
}
// Even an idle renderer must release its listener and browser on withdrawal.
// This timer supplements the latched checks on admission and attachment handoff.
function watchLiveRenderer(server, browser, check, lifecycle = process) {
  let stopped = false;
  function stop(failed) {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (failed) lifecycle.exitCode = 1;
    server.close();
    server.closeAllConnections();
    void browser.close().catch(() => { lifecycle.exitCode = 1; });
  }
  const timer = setInterval(() => {
    try {
      if (check() === true) return;
    } catch { /* Treat custody errors exactly like withdrawal. */ }
    stop(true);
  }, 5000);
  timer.unref();
  server.once("error", () => stop(true));
  browser.once("disconnected", () => stop(true));
  lifecycle.once("SIGTERM", () => stop(false));
  lifecycle.once("SIGINT", () => stop(false));
}

async function liveMain(){
  insist(process.argv.length===3&&process.argv[2]==="live"&&process.env.VAHEDCHI_SYNTHETIC_ONLY===undefined&&process.env.NODE_OPTIONS===undefined&&process.env.NODE_PATH===undefined);
  const {request,check}=createLiveCustody();
  const runtime=resolveRuntimePaths({candidateDir:request.candidateDir,entrypoint:__filename,execPath:process.execPath,browsersPath:path.join(request.rendererDir,"browsers")});
  insist(runtime.candidateDir===request.candidateDir&&runtime.browsersPath===path.join(request.rendererDir,"browsers")&&process.versions.node==="26.15.0"&&require(path.join(runtime.packageDir,"package.json")).version==="1.66.0"&&check());
  process.env.PLAYWRIGHT_BROWSERS_PATH=runtime.browsersPath;
  const browser=await require(runtime.packageDir).chromium.launch({headless:true,chromiumSandbox:true});
  let server;
  try{
    insist(check());
    const {createLiveScopedExportHandler}=require(path.join(runtime.candidateDir,"src/scoped-export-http.cjs"));
    server=await createAssetServer(runtime.candidateDir,createLiveScopedExportHandler({backendPort:request.backendPort,browser,verifyLiveCustody:check}),check);
    insist(check());
  }catch(error){await browser.close();throw error;}
  watchLiveRenderer(server, browser, check);
  server.listen(request.port,"127.0.0.1");
}

async function main() {
  const { VAHEDCHI_SYNTHETIC_ONLY, VAHEDCHI_REHEARSAL_ORIGIN, VAHEDCHI_PORT,
    VAHEDCHI_EXPORT_PORT, VAHEDCHI_CANDIDATE_DIR } = process.env;
  const backendPort = Number(VAHEDCHI_PORT);
  const port = Number(VAHEDCHI_EXPORT_PORT);
  const validPort = value => Number.isInteger(value) && value >= 1024 && value <= 65535;
  if (VAHEDCHI_SYNTHETIC_ONLY !== "1" || VAHEDCHI_REHEARSAL_ORIGIN !== "https://vahedchi.ir" ||
      !validPort(port) || !validPort(backendPort) || port === backendPort ||
      !VAHEDCHI_CANDIDATE_DIR || !path.isAbsolute(VAHEDCHI_CANDIDATE_DIR)) {
    throw Error("Invalid rehearsal settings");
  }
  const runtime = resolveRuntimePaths({ candidateDir: VAHEDCHI_CANDIDATE_DIR, entrypoint: __filename,
    execPath: process.execPath, browsersPath: process.env.PLAYWRIGHT_BROWSERS_PATH });
  if (process.versions.node !== "26.15.0" ||
      require(path.join(runtime.packageDir, "package.json")).version !== "1.66.0") {
    throw Error("Invalid renderer versions");
  }
  process.env.PLAYWRIGHT_BROWSERS_PATH = runtime.browsersPath;
  const browser = await require(runtime.packageDir).chromium.launch({ headless: true, chromiumSandbox: true });
  let server;
  try { server = await createRehearsalServer({ candidateDir: runtime.candidateDir, backendPort, browser }); }
  catch (error) { await browser.close(); throw error; }
  server.once("error", () => {
    process.exitCode = 1;
    void browser.close();
  });
  const stop = () => {
    server.close();
    server.closeAllConnections();
    void browser.close();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  browser.once("disconnected", () => {
    if (server.listening) process.exitCode = 1;
    stop();
  });
  server.listen(port, "127.0.0.1");
}

module.exports = { createRehearsalServer, resolveRuntimePaths, validateRendererInputs, pinRendererDeadline, watchLiveRenderer };
if (require.main === module) (process.argv.length===2 ? main() : liveMain()).catch(() => {
  console.error("Export renderer refused startup");
  process.exitCode = 1;
});
