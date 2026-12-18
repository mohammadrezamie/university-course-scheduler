"use strict";
// Bounded synthetic full-term common-domain audit and Node pure-solver benchmark.
// All 17 contexts are independent. Never accept real records or use a live endpoint.
const assert=require("node:assert/strict"),fs=require("node:fs"),{performance}=require("node:perf_hooks"),{createHash}=require("node:crypto");
const {createScheduler}=require("../../../src/scheduler"),{generateProposals}=require("../../../src/planner"),{createQualityModel,summarizeQuality}=require("../../../src/quality"),policy=require("../../../contracts/faculty-quality/v1/manual-policy.json");
const input=fs.readFileSync(0,"utf8");assert.ok(Buffer.byteLength(input)<=2*1024*1024);
const fixtures=JSON.parse(input);assert.equal(fixtures.length,17);
const criteria=policy.criteria.map(c=>({id:c.id,weight:c.weight,min:policy.scale.min,max:policy.scale.max,minSamples:1}));
const hashes=[],samples=[],perContext=[],seenCourses=new Set(),seenInstructors=new Set();let cpuUs=0,audited=0,expanded=0,repeatChecked=0;
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const close=(a,b)=>typeof a==="number"&&Math.abs(a-b)<0.001;
const spreadRank=spread=>0-Math.round(spread*1000);
// Rust JSON integer zero must compare strictly with positive JavaScript zero.
assert.equal(spreadRank(0),0);assert.equal(spreadRank(-0),0);assert.equal(spreadRank(19.2),-19200);
for(const {workspace:w,rustProposals} of fixtures){
 assert.equal(w.synthetic,true);assert.equal(w.courses.length,12);assert.equal(w.instructors.length,12);assert.equal(w.rooms.length,2);assert.equal(w.profile.slots.length,6);assert.deepEqual(w.sections,[]);
 for(const c of w.courses){assert.ok(!seenCourses.has(c.id));seenCourses.add(c.id);assert.equal(c.demand,1);assert.equal(c.theoryCredits,1);assert.equal(c.practicalCredits,0);assert.equal(c.expectedSize,20);}
 for(const i of w.instructors){assert.ok(!seenInstructors.has(i.id));seenInstructors.add(i.id);assert.equal(i.eligible.length,1);assert.equal(i.maxCredits,1);}
 assert.equal(new Set(w.instructors.flatMap(i=>i.eligible)).size,12);
 const quality=createQualityModel({criteria,aggregates:w.instructors.flatMap(i=>criteria.map(k=>({instructor:i.id,course:i.eligible[0],criterion:k.id,term:"T",source:"S",mean:80,sampleCount:1,verified:true}))),terms:["T"],sources:["S"],demo:true});
 const audit=assignments=>{const engine=createScheduler({...w,sections:assignments});assert.ok(engine.audit().every(x=>x.ok),"Node rejected a full-term common-domain assignment");assert.ok(w.courses.every(c=>engine.demand(c.id).excess===0));const q=summarizeQuality(assignments,quality);return {added:assignments.length,remaining:w.courses.reduce((n,c)=>n+engine.demand(c.id).remaining,0),q};};
 assert.ok(rustProposals.length>0&&rustProposals.length<=3);
 const rust=rustProposals.map(p=>{const x=audit(p.assignments);assert.equal(p.rank[0],x.added);assert.equal(p.qualityMetrics.enabled,true);assert.ok(close(p.qualityMetrics.minimumCourseMean,x.q.minimum));assert.ok(close(p.qualityMetrics.overallMean,x.q.mean));assert.ok(close(p.qualityMetrics.crossCourseSpread,x.q.spread));assert.equal(p.rank[2],Math.round(x.q.minimum*1000));assert.equal(p.rank[3],Math.round(x.q.mean*1000));assert.equal(p.rank[4],spreadRank(x.q.spread));return x;});
 audited+=rust.length;
 const options={engine:createScheduler,quality,summarize:summarizeQuality,beamWidth:24,maxExpansions:50000,maxAdded:12};
 const cpu=process.cpuUsage(),start=performance.now(),node=generateProposals(w,options);samples.push(performance.now()-start);const delta=process.cpuUsage(cpu);cpuUs+=delta.user+delta.system;
 assert.equal(node.qualityApplied,true);assert.ok(node.expansions<=50000);assert.equal(node.optimal,false);
 // A second deterministic replay is deliberately outside the primary timed sample.
 assert.equal(digest(generateProposals(w,options)),digest(node));repeatChecked++;hashes.push(digest(node));
 const best=audit(node.proposals[0].additions),r=rust[0];
 for(const x of [best,r]){assert.equal(x.added,12);assert.equal(x.remaining,0);assert.ok(close(x.q.minimum,80)&&close(x.q.mean,80)&&close(x.q.spread,0));}
 expanded+=node.expansions;perContext.push({added:best.added,remaining:best.remaining,minimum:best.q.minimum,mean:best.q.mean,spread:best.q.spread,nodeExpansions:node.expansions});
}
assert.equal(seenCourses.size,204);assert.equal(seenInstructors.size,204);assert.equal(repeatChecked,17);
samples.sort((a,b)=>a-b);const q=p=>Math.round(samples[Math.ceil(samples.length*p)-1]*100)/100;
console.log(JSON.stringify({hashes,scope:"17 identical independent common-domain contexts; 204 courses, 204 instructors, 34 rooms, 204 new single-component sessions; excludes first two-course context and unknown-demand target",node:{version:process.version,samples:samples.length,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),cpuMs:Math.round(cpuUs/1000),peakRssKiB:process.resourceUsage().maxRSS,totalExpansions:expanded,maxExpansions:Math.max(...perContext.map(x=>x.nodeExpansions)),measurementBoundary:"one fresh Node child; first pure solver per context timed, second replay outside timing; HWM includes whole child and audit"},rustAlternativesAudited:audited,nodeDeterministicContexts:repeatChecked,completeGroups:204,remaining:0,minimumQuality:80,meanQuality:80,qualitySpread:0,perContext}));
