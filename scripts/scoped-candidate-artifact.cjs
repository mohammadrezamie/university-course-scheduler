"use strict";
// Exact-source, synthetic-only qualification artifact. No deployer or data/config copy.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),assert=require("node:assert/strict"),{spawnSync}=require("node:child_process");
const ROOT="research/laravel-rust-storage/",BIN="bin/vahedchi-laravel-storage-research",MANIFEST="candidate-manifest.json";
const SOURCE=["LICENSE","licenses/DarsChin-MIT.txt","assets/fonts/estedad/OFL.txt","assets/fonts/estedad/Estedad-variable.woff2",
 ...["vahedchi-icon.svg","aidarc.webp","azad-university.webp","science-research-branch.webp","takin.webp","takinpro.webp","takintech.webp"].map(n=>"assets/branding/"+n),
 ...["client.js","ui.js","index.html","style.css"].map(n=>ROOT+"browser/"+n),
 ...["scoped-browser-journey.cjs","scoped-report-client.cjs","scoped-rule-client.cjs","scoped-report-workbook.cjs","run-scoped-browser-candidate.cjs"].map(n=>ROOT+"tests/"+n),
 ROOT+"Cargo.lock","scripts/scoped-candidate-artifact.cjs","docs/SCOPED_CANDIDATE_REHEARSAL.md",
 ...["scoped-export-http.cjs","scoped-student-png.cjs","scoped-export-bridge.js","scoped-print-workbook.js","education-report.js","export-files.js"].map(n=>"src/"+n)].sort();
const expected=[...SOURCE,BIN].sort(),sha=b=>crypto.createHash("sha256").update(b).digest("hex"),hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function manifestShape(m){
 assert.ok(m&&m.schema==="vahedchi-scoped-candidate-v1"&&m.syntheticOnly===true&&m.publicationAllowed===false&&m.build==="debug"&&/^[a-f0-9]{40}$/.test(m.testedCommit)&&m.platform==="linux-x64"&&m.node==="26.15.0"&&m.playwright==="1.66.0");
 assert.deepEqual(Object.keys(m).sort(),["schema","syntheticOnly","publicationAllowed","build","testedCommit","platform","node","playwright","files"].sort());
 assert.ok(Array.isArray(m.files));assert.deepEqual(m.files.map(x=>x.path),expected);
 for(const x of m.files){assert.deepEqual(Object.keys(x).sort(),["path","bytes","sha256","mode"].sort());assert.ok(Number.isSafeInteger(x.bytes)&&x.bytes>0&&x.bytes<=(x.path===BIN?512*1024*1024:8*1024*1024)&&hex(x.sha256)&&x.mode===(x.path===BIN?493:420));}
 return m;
}
function regular(file,limit){const s=fs.lstatSync(file);assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<=limit,"Invalid bounded regular file");return fs.readFileSync(file);}
function pathsUnder(dir){const out=[];function visit(rel){for(const e of fs.readdirSync(path.join(dir,rel),{withFileTypes:true})){const p=rel?rel+"/"+e.name:e.name;assert.ok(!e.isSymbolicLink(),"Symlink refused");if(e.isDirectory()){assert.ok(expected.some(x=>x.startsWith(p+"/")),"Unexpected directory");visit(p);}else{assert.ok(e.isFile(),"Nonregular entry");out.push(p);}}}visit("");return out.sort();}
function verify(dir){assert.ok(fs.lstatSync(dir).isDirectory()&&!fs.lstatSync(dir).isSymbolicLink());const m=manifestShape(JSON.parse(regular(path.join(dir,MANIFEST),128*1024).toString("utf8")));
 assert.deepEqual(pathsUnder(dir),[...expected,MANIFEST].sort(),"Unexpected or missing package entry");
 for(const x of m.files){const file=path.join(dir,x.path),b=regular(file,x.path===BIN?512*1024*1024:8*1024*1024);assert.equal(b.length,x.bytes);assert.equal(sha(b),x.sha256,"Hash mismatch: "+x.path);if(x.path===BIN)assert.deepEqual([...b.subarray(0,4)],[127,69,76,70],"Invalid executable header");assert.equal(fs.statSync(file).mode&0o777,x.mode,"Mode mismatch: "+x.path);}
 return m;
}
function git(root,args){const v=spawnSync("git",args,{cwd:root,maxBuffer:10*1024*1024});assert.equal(v.status,0,"Exact Git source unavailable");return v.stdout;}
function create(dir){const root=path.resolve(__dirname,".."),commit=git(root,["rev-parse","HEAD"]).toString("utf8").trim();assert.ok(/^[a-f0-9]{40}$/.test(commit));
 assert.equal(process.platform,"linux");assert.equal(process.arch,"x64");assert.equal(process.versions.node,"26.15.0");
 assert.equal(git(root,["status","--porcelain","--untracked-files=no"]).toString("utf8").trim(),"","Tracked checkout changed");
 if(process.env.VAHEDCHI_EXPECTED_TESTED_COMMIT)assert.equal(process.env.VAHEDCHI_EXPECTED_TESTED_COMMIT,commit);else if(process.env.GITHUB_SHA)assert.equal(process.env.GITHUB_SHA,commit);
 const m={schema:"vahedchi-scoped-candidate-v1",syntheticOnly:true,publicationAllowed:false,build:"debug",testedCommit:commit,platform:"linux-x64",node:"26.15.0",playwright:"1.66.0",files:[]};
 fs.mkdirSync(dir,{mode:0o700});try{
  for(const name of expected){let b,mode=name===BIN?0o755:0o644;
   if(name===BIN){b=regular(path.join(root,ROOT,"target/debug/vahedchi-laravel-storage-research"),512*1024*1024);assert.deepEqual([...b.subarray(0,4)],[127,69,76,70]);}
   else{b=git(root,["show",commit+":"+name]);assert.ok(b.equals(regular(path.join(root,name),8*1024*1024)),"Checkout differs from exact Git blob: "+name);}
   const out=path.join(dir,name);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,b,{flag:"wx",mode});fs.chmodSync(out,mode);m.files.push({path:name,bytes:b.length,sha256:sha(b),mode});
  }
  fs.writeFileSync(path.join(dir,MANIFEST),JSON.stringify(manifestShape(m),null,2)+"\n",{flag:"wx",mode:0o644});verify(dir);return m;
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
}
module.exports={manifestShape,verify,expected};
if(require.main===module){try{const [action,dir,...rest]=process.argv.slice(2);assert.ok(["create","verify"].includes(action)&&dir&&rest.length===0);const m=action==="create"?create(path.resolve(dir)):verify(path.resolve(dir));console.log("Synthetic candidate "+action+": "+m.testedCommit+" / "+m.files.length+" exact files; publication prohibited.");}catch(e){console.error(e.message);process.exitCode=1;}}
