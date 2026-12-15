const {generateProposals}=require("../src/planner");
const {createScheduler}=require("../src/scheduler");
const {createQualityModel,summarizeQuality}=require("../src/quality");
const fixture=require("../examples/synthetic-workspace.json");
function plannerTests(generateProposals,engine,createQualityModel,summarize,base){
 let n=0;const copy=()=>JSON.parse(JSON.stringify(base));const test=(label,fn)=>{if(!fn())throw Error(label);n++};const run=(w,o={})=>generateProposals(w,{engine,summarize,...o});
 let w=copy();w.sections[0].locked=true;const original=JSON.stringify(w);const r=run(w);
 test("input unchanged and locked sections preserved",()=>JSON.stringify(w)===original&&r.proposals[0].existingCount===2&&!r.proposals[0].additions.some(s=>s.id==="SEC01"));
 test("valid proposals and no overassignment",()=>r.proposals.every(p=>engine({...w,sections:[...w.sections,...p.additions]}).audit().every(a=>a.ok)&&p.additions.length<=11));
 test("missing practical template explained",()=>r.proposals[0].unmet.find(x=>x.course==="C03").reasons.some(x=>x.code==="NO_SLOT"));
 test("bounded search",()=>{const x=run(w,{maxExpansions:1});return x.expansions===1&&x.searchLimited&&x.optimal===false});
 test("invalid base blocked",()=>{const x=copy();x.sections[1].room="R01";return run(x).status==="blocked"});
 test("no need no changes",()=>{const x=copy();x.courses.forEach(c=>c.demand=x.sections.filter(s=>s.course===c.id).length);const p=run(x);return p.status==="complete"&&p.proposals[0].additions.length===0});
 // Four instructors, two courses, two sections each, all one time block.
 w=copy();w.sections=[];w.rooms=[];w.courses=w.courses.slice(0,2);w.courses.forEach(c=>c.demand=2);w.profile.days=["Monday"];w.profile.slots=w.profile.slots.filter(s=>s.id==="S04");
 w.instructors=[0,1,2,3].map(i=>({id:"Q"+i,eligible:["C01","C02"],maxCredits:3,availability:[{day:"Monday",start:"16:00",end:"18:30",confirmed:true}]}));
 const criteria=[{id:"K",weight:1,min:0,max:100,minSamples:5}],aggregates=w.instructors.flatMap((i,j)=>w.courses.map(c=>({instructor:i.id,course:c.id,criterion:"K",term:"T",source:"S",mean:j<2?100:40,sampleCount:10,verified:true})));
 const quality=createQualityModel({criteria,aggregates,terms:["T"],sources:["S"],demo:true});
 const fair=run(w,{quality,beamWidth:50,maxExpansions:5000});
 test("quality fairness spreads strong instructors",()=>fair.qualityApplied&&fair.status==="complete"&&fair.proposals[0].metrics.quality.minimum===70&&fair.proposals[0].metrics.quality.spread===0&&fair.proposals[0].metrics.quality.withinCourseSpread===120);
 const excellentWorkspace=copy();excellentWorkspace.sections=[];excellentWorkspace.rooms=[];excellentWorkspace.courses=excellentWorkspace.courses.slice(0,1);excellentWorkspace.courses[0].demand=2;excellentWorkspace.instructors.forEach(i=>i.eligible=i.eligible.filter(c=>c==="C01"));excellentWorkspace.profile.days=["Monday"];excellentWorkspace.profile.slots=excellentWorkspace.profile.slots.filter(s=>s.id==="S04");
 const excellent=run(excellentWorkspace,{quality,beamWidth:50,maxExpansions:5000});
 test("excellent-only plan remains all-excellent",()=>excellent.qualityApplied&&excellent.proposals[0].metrics.quality.minimum===100&&excellent.proposals[0].metrics.quality.mean===100&&excellent.proposals[0].metrics.quality.withinCourseSpread===0&&excellent.proposals[0].additions.every(s=>["Q0","Q1"].includes(s.instructor)));
 const sparse=createQualityModel({criteria,aggregates:aggregates.slice(1),terms:["T"],sources:["S"],demo:true});const incomplete=run(w,{quality:sparse,beamWidth:50});
 test("unknown quality not used to rank",()=>!incomplete.qualityApplied&&incomplete.status==="complete");
 test("same time four instructors permitted",()=>fair.proposals[0].additions.length===4&&fair.proposals[0].additions.every(s=>s.slot==="S04"));
 test("deterministic",()=>JSON.stringify(fair)===JSON.stringify(run(w,{quality,beamWidth:50,maxExpansions:5000})));
 return n;
}
console.log(plannerTests(generateProposals,createScheduler,createQualityModel,summarizeQuality,fixture)+" planner tests passed");
