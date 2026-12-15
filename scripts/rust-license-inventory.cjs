"use strict";
// Extract only public package facts. No Cargo metadata paths, user settings or environment.
const fs=require("node:fs"),assert=require("node:assert/strict");
const data=JSON.parse(fs.readFileSync(0,"utf8"));
assert.ok(Array.isArray(data.packages)&&data.packages.length>0,"Cargo package metadata missing");
const packages=data.packages.map(p=>{
 assert.ok(typeof p.name==="string"&&typeof p.version==="string");
 const source=p.source;
 assert.ok(source===null||typeof source==="string"&&source.startsWith("registry+https://github.com/rust-lang/crates.io-index"),"Unexpected source; review before publishing");
 return {name:p.name,version:p.version,license:typeof p.license==="string"?p.license:null,source:source===null?"local-research-package":"crates.io"};
}).sort((a,b)=>(a.name+"@"+a.version).localeCompare(b.name+"@"+b.version));
console.log(JSON.stringify({schemaVersion:1,scope:"declared licenses only; manual review required",packages},null,2));
