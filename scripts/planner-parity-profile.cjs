"use strict";
// Compare exact merged baseline with candidate, each in a fresh process, no live data.
const assert=require("node:assert/strict"),{execFileSync}=require("node:child_process"),{performance}=require("node:perf_hooks"),{createHash}=require("node:crypto"),vm=require("node:vm");
const {createScheduler}=require("../src/scheduler"),{createQualityModel,summarizeQuality}=require("../src/quality"),base=require("../examples/synthetic-workspace.json");
const baseline="99c370ce005dadf410ad31bff83ff0d34a60fa3c";
const clone=x=>JSON.parse(JSON.stringify(x));
function fixtures(){
 const w=clone(base);w.sections=[];w.rooms=[];w.profile.days=["Saturday","Monday"];w.courses=Array.from({length:12},(_,i)=>({id:"C"+i,theoryCredits:3,practicalCredits:0,demand:2}));
 w.instructors=Array.from({length:8},(_,i)=>({id:"I"+i,eligible:w.courses.filter((c,j)=>j%8===i||(j+1)%8===i).map(c=>c.id),availability:w.profile.days.map(day=>({day,start:"08:00",end:"18:30",confirmed:true}))}));
 const q=createQualityModel({criteria:[{id:"K",weight:1,min:0,max:100,minSamples:5}],aggregates:w.instructors.flatMap((i,j)=>i.eligible.map(course=>({instructor:i.id,course,criterion:"K",term:"T",source:"S",mean:40+j*5,sampleCount:10,verified:true}))),terms:["T"],sources:["S"],demo:true});
 const cases=[["existing",clone(base),{}],["one-expansion",clone(base),{maxExpansions:1}],["wide",w,{beamWidth:30,maxAdded:8,maxExpansions:3000}],["quality",w,{quality:q,beamWidth:20,maxAdded:6,maxExpansions:2000}],["narrow",w,{beamWidth:1,maxAdded:4,maxExpansions:1000}]];
 const blocked=clone(base);blocked.sections[1].room="R01";cases.push(["blocked",blocked,{}]);
 const none=clone(base);none.courses.forEach(c=>c.demand=none.sections.filter(s=>s.course===c.id).length);cases.push(["none",none,{}]);
 return cases;
}
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
if(process.argv[2]){
 const mode=process.argv[2];assert.ok(["baseline","candidate"].includes(mode));
 let generate,engine=createScheduler;
 if(mode==="baseline"){const load=path=>{const mod={exports:{}};vm.runInNewContext(execFileSync("git",["show",baseline+":"+path],{encoding:"utf8"}),{module:mod});return mod.exports;};generate=load("src/planner.js").generateProposals;engine=load("src/scheduler.js").createScheduler;}else generate=require("../src/planner").generateProposals;
 const rows=[],cpu=process.cpuUsage();
 for(const [name,w,opts] of fixtures()){
  const times=[];let hash,expansions;
  const original=digest(w);
  for(let i=0;i<3;i++){const start=performance.now(),out=generate(w,{engine,summarize:summarizeQuality,...opts});times.push(performance.now()-start);assert.equal(digest(w),original);const h=digest(out);if(hash)assert.equal(h,hash);hash=h;expansions=out.expansions??0;for(const p of out.proposals||[])assert.ok(createScheduler({...w,sections:[...w.sections,...p.additions]}).audit().every(a=>a.ok));}
  times.sort((a,b)=>a-b);rows.push({name,hash,expansions,medianMs:Math.round(times[1]*100)/100,maxMs:Math.round(times[2]*100)/100});
 }
 const c=process.cpuUsage(cpu);console.log(JSON.stringify({mode,rows,peakRssKiB:process.resourceUsage().maxRSS,cpuMs:Math.round((c.user+c.system)/1000),node:process.version}));
}else{
 const results=["baseline","candidate"].map(mode=>JSON.parse(execFileSync(process.execPath,[__filename,mode],{encoding:"utf8",timeout:180000})));
 assert.deepEqual(results[0].rows.map(({name,hash,expansions})=>({name,hash,expansions})),results[1].rows.map(({name,hash,expansions})=>({name,hash,expansions})));
 console.log(JSON.stringify({baseline,scope:"same-runner separate child processes, 3 samples/case, full result hash and expansion parity; descriptive timings and whole-child peak RSS",results},null,2));
}
