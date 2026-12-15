"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,".."),docs=path.join(root,"docs");
const register=fs.readFileSync(path.join(docs,"DECISIONS.md"),"utf8"),ledger=JSON.parse(fs.readFileSync(path.join(docs,"EVIDENCE.json"),"utf8"));
assert.equal(ledger.schemaVersion,1);
const ids=[...register.matchAll(/^\| (VC-\d{3}) \|/gm)].map(x=>x[1]);
assert.ok(ids.length&&new Set(ids).size===ids.length);
assert.deepEqual([...ledger.decisions].sort(),[...ids].sort());
for(const [,link] of register.matchAll(/\]\(([^)]+)\)/g)){
 if(/^https?:\/\//.test(link)||link.startsWith("#"))continue;
 const target=path.resolve(docs,link.split("#")[0]);assert.ok(target.startsWith(root+path.sep)&&fs.existsSync(target),"Missing decision link "+link);
}
const statuses=new Set(["passed","failed","pending","skipped","blocked"]),seen=new Set();
for(const e of ledger.entries){
 assert.ok(e.id&&!seen.has(e.id));seen.add(e.id);
 assert.ok(ids.includes(e.decision)&&Number.isSafeInteger(e.pr)&&e.pr>0);assert.match(e.head,/^[a-f0-9]{40}$/);
 assert.ok(statuses.has(e.status)&&Array.isArray(e.runs)&&e.runs.length);
 for(const k of ["scope","limitations","next","rollback"])assert.ok(typeof e[k]==="string"&&e[k].trim());
 for(const run of e.runs){assert.match(run.id,/^[1-9]\d+$/);assert.ok(statuses.has(run.outcome)&&run.scope);}
 if(e.status==="passed")assert.ok(e.runs.every(r=>r.outcome==="passed"));
 if(e.status==="failed")assert.ok(e.runs.some(r=>r.outcome==="failed"));
}
assert.ok(seen.size);
console.log("Documentation consistency: "+ids.length+" decisions, "+seen.size+" exact-head records; remote status not queried.");
