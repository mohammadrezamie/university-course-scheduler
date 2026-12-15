"use strict";
// Schedule the remaining 204 populated planning files in 17 independent bounded contexts.
// This is not a single joint optimizer or cross-context resource booking.
const assert=require("node:assert/strict"),{performance}=require("node:perf_hooks"),bridge=require("../../../src/scoped-export-bridge");
module.exports=async function fullTerm({files,courses,base,stamp,adopt,fileRevs,slots,call,manager,serviceResources}){
 assert.equal(files.length,205);const started=performance.now(),resourcesBefore=serviceResources(),times=[],contexts=[];
 const write=(route,body,file)=>call(route,body,manager()).then(x=>adopt(x,file));
 const read=(route,body)=>call(route,body,manager());
 for(let offset=1;offset<files.length;offset+=12){
  const batch=files.slice(offset,offset+12),pins=()=>batch.map(file=>({file,expectedFileRevision:fileRevs.get(file)})),records=[];
  for(const [j,file] of batch.entries()){
   const course=courses[offset+j],teacher=(await write("catalog/instructor/create",{stamp:stamp(file),name:"Synthetic term instructor",appointment:"faculty",department:null,external:false,max100:100},file)).instructor.id;
   await write("evaluation/save",{stamp:stamp(file),instructor:teacher,course,expectedEvaluationRevision:0,scores:Array.from({length:6},(_,i)=>({criterion:"K0"+(i+1),score:80}))},file);
   const o=(await write("offering/create",{...base(),capacity:20,participants:[{file,course,expectedFileRevision:fileRevs.get(file),kind:"main",seats:20,coverage:"pending",approvalRef:null,approver:null,programLabel:"Synthetic program",cohortLabel:"Synthetic cohort"}]})).offering;
   await write("offering/components",{...base(),offering:o.id,expectedOfferingRevision:1,files:[{file,expectedFileRevision:fileRevs.get(file)}],components:[{theory100:100,practical100:0,participants:[{file,course}],evidenceRef:null}]});
   records.push({file,course,teacher,offering:o.id});
  }
  const ctx=(await write("teaching/context/create",{...base(),name:"Synthetic term context "+contexts.length,files:pins(),rooms:[{name:"Room A",capacity:20},{name:"Room B",capacity:20}]})).context;
  const at=()=>({...base(),context:ctx.id});
  for(const record of records)await write("teaching/rules/create",{...at(),files:pins(),instructorFile:record.file,instructor:record.teacher,eligible:[{file:record.file,course:record.course}],availability:[{day:0,startMinute:480,endMinute:660},{day:1,startMinute:480,endMinute:660}],maxOccupiedMinutes:50});
  await write("teaching/policy/save",{...at(),files:pins(),expectedPolicyRevision:0,policy:{evidenceReference:"Synthetic term policy",minutesPerTheoryCredit:50,minutesPerPracticalCredit:100,requireKnownCreditCap:true,minimumDirectQuality:60,templates:slots.map(s=>({...s,theory100:100,practical100:0,segments:[{startMinute:s.startMinute,endMinute:s.endMinute,kind:"theory"}],breaks:[]})),cohorts:[]}});
  const plan={...at(),files:pins(),targets:records.map(r=>({offering:r.offering,newGroups:0})),slots};
  const started=performance.now(),preview=await read("plan/preview",plan);times.push(performance.now()-started);
  assert.equal(preview.proposals[0].rank[0],batch.length);assert.equal(preview.qualityRankingEnabled,true);assert.ok(preview.expansions<=50000);assert.deepEqual(await read("plan/preview",plan),preview);
  const applied=await write("plan/apply",{plan,proposal:preview.proposals[0].proposal});assert.equal(applied.createdOfferings.length,0);assert.equal(applied.sessions.length,batch.length);
  assert.equal(new Set(applied.sessions.map(s=>s.instructor)).size,batch.length);
  for(const x of applied.sessions){const r=records.find(r=>r.offering===x.offering);assert.equal(x.instructor,r.teacher);assert.equal(x.instructorFile,r.file);assert.equal(x.policyTiming.teachingMinutes,50);assert.equal(x.publicationAllowed,false);}
  const sessions=await read("teaching/sessions",{...at(),limit:100,after:null});assert.equal(sessions.totalPhysicalOccupiedMinutes,batch.length*50);
  for(let i=0;i<sessions.items.length;i++)for(const y of sessions.items.slice(i+1)){const x=sessions.items[i];if(x.day===y.day&&x.startMinute<y.endMinute&&y.startMinute<x.endMinute)assert.notEqual(x.room,y.room);}
  const review=await read("teaching/policy/revalidate",at());assert.equal(review.valid,true);assert.equal(review.checkedSessions,batch.length);
  for(const record of records){const d=await read("demand/page",{stamp:stamp(record.file),limit:10});assert.equal(d.items[0].draftGroups,1);assert.equal(d.items[0].groupsWithAllComponentsScheduled,1);assert.equal(d.items[0].remainingDraftGroups,0);assert.equal(d.items[0].fulfilledGroups,null);}
  const e=await read("report/snapshot",{...stamp(batch[0]),audience:"education"});assert.ok(bridge.educationFiles(e).xlsx().length>0);
  contexts.push({count:batch.length,expansions:preview.expansions});
 }
 assert.equal(contexts.length,17);assert.equal(contexts.reduce((n,x)=>n+x.count,0),204);
 times.sort((a,b)=>a-b);const q=p=>Math.round(times[Math.ceil(times.length*p)-1]*100)/100;
 const resourcesAfter=serviceResources(),serviceCpuTicksDelta=resourcesAfter.cpuTicks-resourcesBefore.cpuTicks;
 assert.ok(serviceCpuTicksDelta>=0);
 return {scope:"independent contexts, not joint cross-context booking",additionalContexts:contexts.length,additionalScheduledFiles:204,additionalSessions:204,previewSamples:times.length,previewP50Ms:q(.5),previewP95Ms:q(.95),previewP99Ms:q(.99),maxExpansions:Math.max(...contexts.map(x=>x.expansions)),elapsedMs:Math.round(performance.now()-started),serviceCpuTicksDelta,serviceCpuMsDelta:Math.round(serviceCpuTicksDelta*1000/resourcesAfter.cpuClockTicksPerSecond),serviceRssDeltaKiB:resourcesAfter.rssKiB-resourcesBefore.rssKiB,servicePeakRssKiB:Math.max(resourcesBefore.peakRssKiB,resourcesAfter.peakRssKiB),serviceBefore:resourcesBefore,serviceAfter:resourcesAfter};
};
