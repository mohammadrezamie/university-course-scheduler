"use strict";
// Bounded synthetic acceptance: real process, 205 populated files, five editors,
// deterministic five-group scheduling, concurrent commit and audit rollback.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{performance}=require("node:perf_hooks"),{DatabaseSync}=require("node:sqlite");
const bridge=require("../../../src/scoped-export-bridge");
module.exports=async function workload({temp,cli,start,stop,post,login,request,serviceResources,acceptFixture}){
 const dir=path.join(temp,"planner-workload"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);let root=await login("root",secret);
 const call=async(route,body,cookie=root,status=200)=>(await post("/scoped/v1/"+route,body,cookie,status)).value;
 const space=await call("workspace/create",{name:"Workload workspace"}),foreign=await call("workspace/create",{name:"Unrelated workspace"}),term=await call("term/publish",{name:"Synthetic semester"});
 const managerGrant=await call("invite",{space:space.id,expectedRevision:space.revision,role:"manager",name:"Manager"});
 const managerPassword=await acceptFixture(managerGrant);let rev=managerGrant.revision,manager=await login(managerGrant.username,managerPassword);
 const grants=[];for(let i=0;i<3;i++){const g=await call("invite",{space:space.id,expectedRevision:rev,role:"representative",name:"Representative "+i},manager);grants.push(g);rev=g.revision;}
 const passwords=[];for(const g of grants)passwords.push(await acceptFixture(g));
 let reps=await Promise.all(grants.map((g,i)=>login(g.username,passwords[i])));
 const otherGrant=await call("invite",{space:foreign.id,expectedRevision:foreign.revision,role:"manager",name:"Foreign"}),other=await login(otherGrant.username,await acceptFixture(otherGrant));
 const base=()=>({space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1});
 const files=[],fileRevs=new Map(),courses=[];
 const stamp=file=>({...base(),file,expectedFileRevision:fileRevs.get(file)});
 const adopt=(x,file)=>{rev=x.revision;if(file)fileRevs.set(file,x.fileRevision);else if(Array.isArray(x.files))for(const f of x.files)fileRevs.set(f.file,f.revision);else if(x.files)for(const [f,v] of Object.entries(x.files))fileRevs.set(f,v);return x;};
 const setupStart=performance.now();
 for(let i=0;i<205;i++){
  const created=await call("file/create",{...base(),name:"Synthetic program "+i},manager);rev=created.revision;const f=created.file.id;files.push(f);fileRevs.set(f,created.file.revision);
  const c=adopt(await call("catalog/course/create",{stamp:stamp(f),code:"C001",name:"Synthetic course "+i,theory100:100,practical100:0},manager),f).course;courses.push(c.id);
  adopt(await call("demand/save",{stamp:stamp(f),course:c.id,expectedDemandRevision:0,requested:i===0?5:1},manager),f);
 }
 const setupMs=performance.now()-setupStart;
 const file=files[0],pins=()=>[{file,expectedFileRevision:fileRevs.get(file)}];
 const b=adopt(await call("catalog/course/create",{stamp:stamp(file),code:"C002",name:"Synthetic second course",theory100:100,practical100:0},reps[0]),file).course.id;
 const unknown=adopt(await call("catalog/course/create",{stamp:stamp(file),code:"C003",name:"Synthetic unknown demand",theory100:100,practical100:0},reps[0]),file).course.id;
 adopt(await call("demand/save",{stamp:stamp(file),course:b,expectedDemandRevision:0,requested:1},reps[0]),file);
 const selected=[courses[0],b,unknown],teachers=[];
 for(let i=0;i<2;i++)teachers.push(adopt(await call("catalog/instructor/create",{stamp:stamp(file),name:"Synthetic teacher "+i,appointment:"faculty",department:null,external:false,max100:300},manager),file).instructor.id);
 for(let i=0;i<2;i++)for(let j=0;j<3;j++)adopt(await call("evaluation/save",{stamp:stamp(file),instructor:teachers[i],course:selected[j],expectedEvaluationRevision:0,scores:Array.from({length:6},(_,k)=>({criterion:"K0"+(k+1),score:i?70:90}))},manager),file);
 const groups=[];
 for(const course of selected){
  const o=adopt(await call("offering/create",{...base(),capacity:20,participants:[{file,course,expectedFileRevision:fileRevs.get(file),kind:"main",seats:20,coverage:"pending",approvalRef:null,approver:null,programLabel:"Synthetic",cohortLabel:"Synthetic cohort"}]},manager)).offering;
  const c=adopt(await call("offering/components",{...base(),offering:o.id,expectedOfferingRevision:1,files:pins(),components:[{theory100:100,practical100:0,participants:[{file,course}],evidenceRef:null}]},manager)).offering;
  groups.push({id:o.id,component:c.components[0].id});
 }
 const context=adopt(await call("teaching/context/create",{...base(),name:"Synthetic context",files:pins(),rooms:[{name:"Room A",capacity:20},{name:"Room B",capacity:20},{name:"Insufficient",capacity:5}]},manager)).context;
 const at=()=>({...base(),context:context.id});
 const slots=Array.from({length:6},(_,i)=>({day:i<3?0:1,startMinute:480+(i%3)*60,endMinute:530+(i%3)*60}));
 for(const teacher of teachers)adopt(await call("teaching/rules/create",{...at(),files:pins(),instructorFile:file,instructor:teacher,eligible:selected.map(course=>({file,course})),availability:[{day:0,startMinute:480,endMinute:660},{day:1,startMinute:480,endMinute:660}],maxOccupiedMinutes:150},manager));
 adopt(await call("teaching/policy/save",{...at(),files:pins(),expectedPolicyRevision:0,policy:{evidenceReference:"Synthetic policy",minutesPerTheoryCredit:50,minutesPerPracticalCredit:100,requireKnownCreditCap:true,minimumDirectQuality:60,templates:slots.map(s=>({...s,theory100:100,practical100:0,segments:[{startMinute:s.startMinute,endMinute:s.endMinute,kind:"theory"}],breaks:[]})),cohorts:[]}},manager));
 const initial=adopt(await call("teaching/session/create",{...at(),files:pins(),offering:groups[0].id,component:groups[0].component,instructorFile:file,instructor:teachers[0],room:context.rooms[0].id,...slots[0]},manager)).session;
 const plan=()=>({...at(),files:pins(),targets:[{offering:groups[0].id,newGroups:4},{offering:groups[1].id,newGroups:0},{offering:groups[2].id,newGroups:0}],slots});
 const proposal=plan();await call("plan/preview",proposal,other,404);
 const p=await call("plan/preview",proposal,manager);
 assert.equal(p.proposals[0].rank[0],5);assert.equal(p.proposals[0].assignments.length,5);assert.equal(p.qualityRankingEnabled,true);assert.ok(p.expansions<=50000);
 assert.equal(p.targets.at(-1).reason,"demand-unknown");assert.equal(p.bestProposalOutcomes.at(-1).reason,"demand-unknown");
 assert.ok(p.targets[0].components[0].rejectedAtStage["room-capacity"]>0);
 const samples=[],resourceBefore=serviceResources();
 for(let round=0;round<3;round++){
  await Promise.all([root,manager,...reps].map(async cookie=>{const s=performance.now(),x=await call("plan/preview",proposal,cookie);samples.push(performance.now()-s);assert.deepEqual(x,p);}));
 }
 const resourceAfter=serviceResources();
 const walk=async(cookie)=>{let cursor=null;const ids=[];do{const x=await call("files",{...base(),limit:37,cursor},cookie);ids.push(...x.files.map(f=>f.id));cursor=x.cursor;}while(cursor);assert.equal(ids.length,205);assert.equal(new Set(ids).size,205);assert.deepEqual(ids.slice().sort(),files.slice().sort());};
 await walk(manager);await walk(reps[0]);
 const snapshot=()=>call("report/snapshot",{...stamp(file),audience:"student"},manager);
 const before=await snapshot(),apply={plan:proposal,proposal:p.proposals[0].proposal};
 await stop();
 const db=new DatabaseSync(path.join(dir,"scope.sqlite"));
 try{db.exec("CREATE TRIGGER workload_rollback BEFORE INSERT ON scope_events WHEN NEW.operation='createDraftSession' AND (SELECT count(*) FROM scoped_draft_sessions)=3 BEGIN SELECT RAISE(ABORT,'synthetic workload rollback'); END");}finally{db.close();}
 // Only re-authenticate actors needed by the next step. The legacy synthetic
 // authentication throttle persists across restart; do not clear or weaken it.
 const reconnect=async(indices)=>{manager=await login(managerGrant.username,managerPassword);reps=await Promise.all(indices.map(i=>login(grants[i].username,passwords[i])));};
 await start(env);await reconnect([0]);await call("plan/apply",apply,reps[0],500);assert.deepEqual(await snapshot(),before);await stop();
 const clean=new DatabaseSync(path.join(dir,"scope.sqlite"));try{clean.exec("DROP TRIGGER workload_rollback");assert.equal(clean.prepare("SELECT count(*) n FROM scoped_draft_sessions").get().n,1);assert.equal(clean.prepare("SELECT count(*) n FROM scoped_offerings").get().n,3);}finally{clean.close();}
 await start(env);await reconnect([0,1,2]);
 const applyStart=performance.now(),race=await Promise.all([manager,reps[0]].map(cookie=>request("/scoped/v1/plan/apply",apply,cookie)));const applyMs=performance.now()-applyStart;
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);const win=race.find(r=>r.status===200).value;assert.equal(win.sessions.length,5);assert.equal(win.createdOfferings.length,4);adopt(win);
 const progress=await call("demand/page",{stamp:stamp(file),limit:10},reps[1]);const a=progress.items.find(x=>x.id===selected[0]);assert.equal(a.draftGroups,5);assert.equal(a.groupsWithAllComponentsScheduled,5);assert.equal(a.remainingDraftGroups,0);assert.equal(a.fulfilledGroups,null);
 const sessions=await call("teaching/sessions",{...at(),limit:100,after:null},manager);const active=sessions.items.filter(s=>s.state==="draft");assert.equal(active.length,6);assert.equal(sessions.totalPhysicalOccupiedMinutes,300);
 for(const teacher of teachers)assert.equal(active.filter(s=>s.instructor===teacher).length,3);
 for(let i=0;i<active.length;i++)for(const y of active.slice(i+1)){const x=active[i];if(x.day===y.day&&x.startMinute<y.endMinute&&y.startMinute<x.endMinute)assert.ok(x.room!==y.room&&x.instructor!==y.instructor&&x.offering!==y.offering);}
 const student=await snapshot();const model=bridge.studentModel(student);assert.equal(model.days.flatMap(d=>d.classes).length,6);
 const education=await call("report/snapshot",{...stamp(file),audience:"education"},manager);assert.ok(bridge.educationFiles(education).xlsx().length>0);
 const review=await call("teaching/policy/revalidate",at(),manager);assert.equal(review.valid,true);assert.equal(review.checkedSessions,6);
 await call("plan/apply",apply,manager,409);await walk(reps[2]);await stop();await start(env);await reconnect([]);assert.deepEqual(await snapshot(),student);await walk(manager);await stop();
 samples.sort((a,b)=>a-b);const q=p=>Math.round(samples[Math.ceil(samples.length*p)-1]*100)/100;
 const metrics={syntheticOnly:true,build:"debug",files:205,populatedFiles:205,scheduledContexts:1,activeSessions:6,parallelGroupsForOneCourse:5,editors:5,previewSamples:samples.length,previewP50Ms:q(.5),previewP95Ms:q(.95),previewP99Ms:q(.99),setupMs:Math.round(setupMs),concurrentApplyMs:Math.round(applyMs),previewResponseBytes:Buffer.byteLength(JSON.stringify(p)),expansions:p.expansions,serviceBefore:resourceBefore,serviceAfter:resourceAfter};
 const out=process.env.VAHEDCHI_REPORT_ARTIFACTS||"/tmp/vch-scoped-report";fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"planner-workload-metrics.json"),JSON.stringify(metrics,null,2));console.log("Scoped workload "+JSON.stringify(metrics));
};
