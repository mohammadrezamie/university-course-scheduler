"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),crypto=require("node:crypto"),{execFileSync}=require("node:child_process");
const outputs=["dist/typed-views.js","dist/typed-views.css"],{gzipSync}=require("node:zlib");assert.deepEqual(fs.readdirSync("dist").sort(),["typed-views.css","typed-views.js"]);
for(const f of outputs){const s=fs.statSync(f);assert.ok(s.isFile()&&s.size>0&&s.size<=(f.endsWith(".js")?600000:100000),"Candidate payload bound: "+f);const bytes=fs.readFileSync(f),gzip=gzipSync(bytes,{level:9}).length;assert.ok(gzip<=(f.endsWith(".js")?120000:30000),"Compressed candidate payload bound: "+f);if(f.endsWith(".js"))assert.ok(!/process\.env\.NODE_ENV|react-dom-client\.development\.js/.test(bytes.toString("utf8")),"Development runtime in browser asset");console.log(f+" "+s.size+" bytes; gzip "+gzip+" bytes");}
const packages=["react","react-dom","scheduler","tailwindcss"];let notices="Synthetic frontend runtime notices; complete release review remains separate.\n";
for(const name of packages){const dir="node_modules/"+name,p=JSON.parse(fs.readFileSync(dir+"/package.json","utf8"));assert.equal(p.name,name);const file=fs.readdirSync(dir).find(x=>/^LICENSE(?:\.md|\.txt)?$/i.test(x));assert.ok(file,"Missing runtime notice: "+name);const text=fs.readFileSync(dir+"/"+file,"utf8");assert.ok(text.length>100&&text.length<100000);notices+="\n--- "+name+" "+p.version+" ---\n"+text+"\n";}
fs.writeFileSync("typed-runtime-notices.txt",notices);
fs.writeFileSync("typed-commit.txt",execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}));
const entries=["package-lock.json","typed-lock-inventory.json","typed-runtime-notices.txt","typed-commit.txt",...outputs].map(name=>crypto.createHash("sha256").update(fs.readFileSync(name)).digest("hex")+"  "+name);
fs.writeFileSync("typed-build.sha256",entries.join("\n")+"\n");
