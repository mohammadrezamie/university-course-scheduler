"use strict";
// Test-only common-domain comparison; not an HTTP/service parity or speed claim.
const assert=require("node:assert/strict"),fs=require("node:fs"),{performance}=require("node:perf_hooks"),{createHash}=require("node:crypto");
const {createScheduler}=require("../../../src/scheduler"),{generateProposals}=require("../../../src/planner"),{createQualityModel,summarizeQuality}=require("../../../src/quality"),weights=require("../../../examples/default-quality-weights.json");
const input=JSON.parse(fs.readFileSync(0,"utf8")),{workspace:w,rustProposals}=input;
assert.equal(w.synthetic,true);assert.equal(w.courses.length,2);assert.equal(w.instructors.length,2);assert.equal(w.profile.slots.length,6);assert.equal(w.sections.length,1);assert.ok(rustProposals.length>0&&rustProposals.length<=3);
const criteria=weights.criteria.map(c=>({id:c.id,weight:c.weight,min:0,max:100,minSamples:1}));
const quality=createQualityModel({criteria,aggregates:w.instructors.flatMap((i,j)=>w.courses.flatMap(c=>criteria.map(k=>({instructor:i.id,course:c.id,criterion:k.id,term:"T",source:"S",mean:j?70:90,sampleCount:1,verified:true})))),terms:["T"],sources:["S"],demo:true});
const audit=additions=>{const sections=[...w.sections,...additions],engine=createScheduler({...w,sections});assert.ok(engine.audit().every(x=>x.ok),"independent reference rejected assignment");assert.ok(w.courses.every(c=>engine.demand(c.id).excess===0));return {added:additions.length,remaining:w.courses.reduce((n,c)=>n+engine.demand(c.id).remaining,0),quality:summarizeQuality(sections,quality)};};
const rust=rustProposals.map(audit);assert.equal(rust[0].added,5);assert.equal(rust[0].remaining,0);
const samples=[],cpuStart=process.cpuUsage();let digest=null,result;
for(let i=0;i<3;i++){const t=performance.now(),x=generateProposals(w,{engine:createScheduler,quality,summarize:summarizeQuality,beamWidth:24,maxExpansions:50000,maxAdded:5});samples.push(performance.now()-t);const d=createHash("sha256").update(JSON.stringify(x)).digest("hex");if(digest)assert.equal(d,digest);digest=d;result=x;}
const cpu=process.cpuUsage(cpuStart);assert.equal(result.qualityApplied,true);assert.equal(result.proposals[0].additions.length,5);const node=result.proposals.map(p=>audit(p.additions));assert.equal(node[0].remaining,0);
const metrics=x=>({added:x.added,remaining:x.remaining,minimumQuality:x.quality.minimum,meanQuality:x.quality.mean,qualitySpread:x.quality.spread});
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({scope:"identical two-course/six-slot common-domain constraints, fixed one-credit/50-minute groups; Node pure solver versus Rust authenticated HTTP, unknown demand tested separately, different ranking objectives and memory boundaries",node:{version:process.version,samples:samples.map(n=>Math.round(n*100)/100),medianMs:Math.round(samples[1]*100)/100,cpuMs:Math.round((cpu.user+cpu.system)/1000),peakRssKiB:process.resourceUsage().maxRSS,expansions:result.expansions,best:metrics(node[0])},rustIndependentlyAudited:rust.length,rustBest:metrics(rust[0]),sameCompleteDemand:true}));
