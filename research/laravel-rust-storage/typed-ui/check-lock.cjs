"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),crypto=require("node:crypto");
// Candidate lock downloaded from exact CI 49654135730, artifact 16933092136.
// Only the exact observed bytes may be installed. If registry resolution drifts, stop.
const lockSha256="ce5f9ba437476b59f39288082afa6e3444f38e13a06ee416ebb0ffef39bef515";
const parent="node_modules/@tailwindcss/oxide-wasm32-wasi";
const bundle=Object.freeze({"@emnapi/core":"1.11.3","@emnapi/runtime":"1.11.3","@emnapi/wasi-threads":"1.2.3","@napi-rs/wasm-runtime":"1.2.2","@tybys/wasm-util":"0.10.3","tslib":"2.8.1"});
const parentIntegrity="sha512-OJhFmlEfdzMr+avACdi40RPtnkW0B6hXyxL/8r+tnEHBWZji36CYRjEXrrvgBmaYsD3oEOBqwYFRKsYvzFe7Bw==";
function registry(x,name){
 assert.ok(!x.link&&!x.inBundle,"Unverified linked or bundled dependency: "+name);
 assert.ok(typeof x.version==="string"&&x.version.length<100);const url=new URL(x.resolved);assert.equal(url.protocol,"https:");assert.equal(url.hostname,"registry.npmjs.org");assert.ok(!url.port&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname.endsWith(".tgz"));
 assert.match(x.integrity,/^sha512-[A-Za-z0-9+/=]+$/,"Missing strong integrity: "+name);
}
function inspect(pkg,lock){
 assert.equal(lock.lockfileVersion,3);assert.equal(lock.name,pkg.name);assert.equal(lock.version,pkg.version);assert.ok(lock.packages&&typeof lock.packages==="object");
 const root=lock.packages[""];assert.deepEqual(root.dependencies,pkg.dependencies);assert.deepEqual(root.devDependencies,pkg.devDependencies);assert.deepEqual(root.engines,pkg.engines);
 for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})){assert.match(version,/^\d+\.\d+\.\d+$/);assert.equal(lock.packages["node_modules/"+name]?.version,version,"Direct version changed: "+name);}
 const outer=lock.packages[parent];assert.ok(outer);registry(outer,parent);assert.equal(outer.version,"4.3.5");assert.equal(outer.integrity,parentIntegrity);assert.equal(outer.dev,true);assert.equal(outer.optional,true);assert.deepEqual([...outer.bundleDependencies].sort(),Object.keys(bundle).sort());
 const rows=[],seen=new Set();
 for(const [name,x] of Object.entries(lock.packages)){if(name==="")continue;
  assert.ok(/^node_modules\//.test(name)&&!name.split("/").includes("..")&&!x.link,"Invalid dependency path: "+name);
  let integritySource=name;
  if(x.inBundle===true){
   assert.ok(name.startsWith(parent+"/node_modules/"),"Unapproved bundled dependency: "+name);const leaf=name.slice((parent+"/node_modules/").length);
   assert.ok(Object.hasOwn(bundle,leaf)&&!seen.has(leaf),"Unapproved or duplicate bundle member: "+name);seen.add(leaf);
   assert.equal(x.version,bundle[leaf]);assert.equal(x.dev,true);assert.equal(x.optional,true);assert.ok(!x.resolved&&!x.integrity,"Bundled member must inherit verified parent tarball");integritySource=parent;
  }else registry(x,name);
  rows.push({path:name,version:x.version,license:x.license??"REVIEW_REQUIRED",dev:!!x.dev,optional:!!x.optional,hasInstallScript:!!x.hasInstallScript,integritySource});
 }
 assert.deepEqual([...seen].sort(),Object.keys(bundle).sort());return rows.sort((a,b)=>a.path.localeCompare(b.path));
}
function verifyBytes(raw){assert.equal(crypto.createHash("sha256").update(raw).digest("hex"),lockSha256,"Exact reviewed lock changed; recover the known artifact or review a new lock");}
module.exports={inspect,verifyBytes,lockSha256,parent,bundle,parentIntegrity};
if(require.main===module){
 const pkg=JSON.parse(fs.readFileSync("package.json","utf8")),raw=fs.readFileSync("package-lock.json");verifyBytes(raw);
 const rows=inspect(pkg,JSON.parse(raw));fs.writeFileSync("typed-lock-inventory.json",JSON.stringify(rows,null,2)+"\n");
 console.log("Exact frontend lock: "+rows.length+" package entries, six integrity-inherited optional WASM bundle members, lifecycle scripts disabled; full license review remains required.");
}
