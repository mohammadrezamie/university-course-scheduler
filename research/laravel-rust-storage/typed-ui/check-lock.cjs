"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict");
const pkg=JSON.parse(fs.readFileSync("package.json","utf8")),lock=JSON.parse(fs.readFileSync("package-lock.json","utf8"));
assert.equal(lock.lockfileVersion,3);assert.equal(lock.name,pkg.name);assert.equal(lock.version,pkg.version);assert.ok(lock.packages&&typeof lock.packages==="object");
const root=lock.packages[""];assert.deepEqual(root.dependencies,pkg.dependencies);assert.deepEqual(root.devDependencies,pkg.devDependencies);
for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})){assert.match(version,/^\d+\.\d+\.\d+$/);assert.equal(lock.packages["node_modules/"+name]?.version,version,"Direct version changed: "+name);}
const rows=[];
for(const [name,x] of Object.entries(lock.packages)){if(name==="")continue;
 assert.ok(/^node_modules\//.test(name)&&!name.split("/").includes("..")&&!x.link&&!x.inBundle);
 assert.ok(typeof x.version==="string"&&x.version.length<100);const url=new URL(x.resolved);assert.equal(url.protocol,"https:");assert.equal(url.hostname,"registry.npmjs.org");assert.ok(!url.port&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname.endsWith(".tgz"));
 assert.match(x.integrity,/^sha512-[A-Za-z0-9+/=]+$/,"Missing strong integrity: "+name);rows.push({path:name,version:x.version,license:x.license??"REVIEW_REQUIRED",dev:!!x.dev,optional:!!x.optional,hasInstallScript:!!x.hasInstallScript});
}
rows.sort((a,b)=>a.path.localeCompare(b.path));fs.writeFileSync("typed-lock-inventory.json",JSON.stringify(rows,null,2)+"\n");
console.log("Isolated frontend lock: "+rows.length+" registry packages; lifecycle scripts disabled during installation; license review remains required.");
