"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),{inspect,verifyBytes,parent,bundle}=require("./check-lock.cjs");
const pkg=JSON.parse(fs.readFileSync("package.json","utf8")),raw=fs.readFileSync("package-lock.json"),lock=JSON.parse(raw);
verifyBytes(raw);const rows=inspect(pkg,lock);assert.equal(rows.length,81);assert.equal(rows.filter(x=>x.integritySource===parent&&x.path!==parent).length,6);
const leaf=parent+"/node_modules/tslib",react="node_modules/react";
const cases=[
 d=>{d.packages[parent].integrity="sha512-fake";},
 d=>{d.packages[leaf].version="0.0.1";},
 d=>{d.packages[leaf].resolved="https://registry.npmjs.org/fake.tgz";},
 d=>{d.packages[react].link=true;},
 d=>{d.packages[react].resolved="https://example.invalid/react.tgz";},
 d=>{d.packages[react].inBundle=true;},
 d=>{delete d.packages[leaf];},
 d=>{d.packages[react].version="0.0.0";},
 d=>{d.packages[parent].bundleDependencies.push("unexpected");},
 d=>{d.packages[leaf].optional=false;}
];
for(const mutate of cases){const d=structuredClone(lock);mutate(d);assert.throws(()=>inspect(pkg,d));}
const altered=Buffer.from(raw);altered[0]^=1;assert.throws(()=>verifyBytes(altered));assert.equal(Object.keys(bundle).length,6);
console.log("Exact lock contract: 81 entries, six inherited, "+(cases.length+1)+" tamper cases denied.");
