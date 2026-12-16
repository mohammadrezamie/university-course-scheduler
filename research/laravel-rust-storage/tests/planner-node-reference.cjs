"use strict";
// Test-only common-domain comparison; not an HTTP/service parity or speed claim.
const assert=require("node:assert/strict"),fs=require("node:fs"),{performance}=require("node:perf_hooks"),{createHash}=require("node:crypto");
const {createScheduler}=require("../../../src/scheduler"),{generateProposals}=require("../../../src/planner"),{createQualityModel,summarizeQuality}=require("../../../src/quality"),manualPolicy=require("../../../contracts/faculty-quality/v1/manual-policy.json");
const input=JSON.parse(fs.readFileSync(0,"utf8")),{workspace:w,rustProposals,manualScores}=input;
assert.equal(w.synthetic,true);assert.equal(w.courses.length,2);assert.equal(w.instructors.length,2);assert.equal(w.profile.slots.length,6);assert.equal(w.sections.length,1);assert.ok(rustProposals.length>0&&rustProposals.length<=3);assert.ok(rustProposals.every(p=>Array.isArray(p.assignments)&&Array.isArray(p.rank)&&p.qualityMetrics?.enabled===true));
const criteria=manualPolicy.criteria.map(c=>({id:c.id,weight:c.weight,min:manualPolicy.scale.min,max:manualPolicy.scale.max,minSamples:1}));
assert.deepEqual(manualScores.map(scores=>scores.reduce((sum,value,i)=>sum+value*manualPolicy.criteria[i].weight,0)/100),[66,34]);
const quality=createQualityModel({criteria,aggregates:w.instructors.flatMap((i,j)=>w.courses.flatMap(c=>criteria.map((k,index)=>({instructor:i.id,course:c.id,criterion:k.id,term:"T",source:"S",mean:manualScores[j][index],sampleCount:1,verified:true})))),terms:["T"],sources:["S"],demo:true});
const audit=assignments=>{const sections=[...w.sections,...assignments],engine=createScheduler({...w,sections});assert.ok(engine.audit().every(x=>x.ok),"independent reference rejected assignment");assert.ok(w.courses.every(c=>engine.demand(c.id).excess===0));return {added:assignments.length,remaining:w.courses.reduce((n,c)=>n+engine.demand(c.id).remaining,0),quality:summarizeQuality(sections,quality)};};
const close=(a,b)=>Math.abs(a-b)<0.001;
const rust=rustProposals.map(p=>{const x=audit(p.assignments),m=p.qualityMetrics;assert.equal(m.enabled,true);assert.ok(close(m.minimumCourseMean,x.quality.minimum));assert.ok(close(m.overallMean,x.quality.mean));assert.ok(close(m.crossCourseSpread,x.quality.spread));assert.equal(p.rank[2],Math.round(x.quality.minimum*1000));assert.equal(p.rank[3],Math.round(x.quality.mean*1000));assert.equal(p.rank[4],-Math.round(x.quality.spread*1000));return x;});assert.equal(rust[0].added,5);assert.equal(rust[0].remaining,0);
const samples=[],cpuStart=process.cpuUsage();let digest=null,result;
for(let i=0;i<3;i++){const t=performance.now(),x=generateProposals(w,{engine:createScheduler,quality,summarize:summarizeQuality,beamWidth:24,maxExpansions:50000,maxAdded:5});samples.push(performance.now()-t);const d=createHash("sha256").update(JSON.stringify(x)).digest("hex");if(digest)assert.equal(d,digest);digest=d;result=x;}
const cpu=process.cpuUsage(cpuStart);assert.equal(result.qualityApplied,true);assert.equal(result.proposals[0].additions.length,5);const node=result.proposals.map(p=>audit(p.additions));assert.equal(node[0].remaining,0);
// The fixed six-session fixture has three sessions per teacher. B must
// receive 66, leaving two 66-point and three 34-point sessions for A.
const expected={minimum:46.8,mean:50,spread:19.2};
for(const key of ["minimum","mean","spread"]){
 assert.ok(close(node[0].quality[key],expected[key]),`Node best ${key}: expected ${expected[key]}, got ${node[0].quality[key]}`);
 assert.ok(close(rust[0].quality[key],expected[key]),`Rust best ${key}: expected ${expected[key]}, got ${rust[0].quality[key]}`);
}
const metrics=x=>({added:x.added,remaining:x.remaining,minimumQuality:x.quality.minimum,meanQuality:x.quality.mean,qualitySpread:x.quality.spread});
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({scope:"identical two-course/six-slot common-domain constraints, fixed one-credit/50-minute groups and immutable manual-policy weights; Node pure solver and Rust authenticated HTTP share the same weighted measured-quality objective; service and memory boundaries remain distinct",node:{version:process.version,samples:samples.map(n=>Math.round(n*100)/100),medianMs:Math.round(samples[1]*100)/100,cpuMs:Math.round((cpu.user+cpu.system)/1000),peakRssKiB:process.resourceUsage().maxRSS,expansions:result.expansions,measurementBoundary:"fresh Node child process; three pure-solver runs; process.cpuUsage and process.resourceUsage; excludes HTTP/server overhead",best:metrics(node[0])},rustIndependentlyAudited:rust.length,rustBest:metrics(rust[0]),sameCompleteDemand:true,sameQualityObjective:true}));
